using System.Net;
using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Xunit;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ab;

/// <summary>
/// Repair-U2ab (U2-C62, D-514..D-518), full pre-U2 review F1-F4 on the 03_12 QC / RTG registers, through the real host:
/// F1 a void (register void or Admin job correction) that leaves a workbook part without app installations restores the workbook's
/// current values in place, and the import treats such a part as workbook-owned; F2 register and job replacements dated before the
/// workbook's latest date and a Baseline over a recorded condition are refused; F3 the Fleet overdue count is a SQL count equal to
/// the register's flags; F4 the unfiltered spare-part export covers the full register in one file.
/// </summary>
public sealed class WorkbookVoidAndOrderTests
{
    private static readonly SystemClock Clock = new();
    private const string A = "/eq-maintenance/api/v1";
    private static readonly string[] StateFields =
        ["condition", "replacedOn", "fittedOn", "brand", "serialNumber", "remarks", "itemDescription", "currentInstallationId", "nextPredictedReplacement",
         "predictionSource", "flag", "shownInRightCard"];

    private static string State(JsonElement row) => string.Join("|", StateFields.Select(f => row.GetProperty(f).ToString()));

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Voids_restore_workbook_state_register_writes_follow_workbook_history_fleet_counts_in_sql_and_full_export()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ab-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ab-test", default);
            var w = await Work.StartAsync(database);
            using var host = w.Factory;
            var admin = await database.AddUserAsync(EqRoles.Admin);
            var today = BusinessDate.Today(Clock);

            // Workbook data assumption behind the dialog's min date (D-515): a replaced workbook part's fitted date is its last replacement.
            Assert.False(await db.PartPositions.AnyAsync(p => p.ComponentWorkbookRow != null && p.ComponentWorkbookReplacedOn != null
                && p.ComponentWorkbookFittedOn != p.ComponentWorkbookReplacedOn));

            var pending = (await db.ApprovalRequests.AsNoTracking().Where(a => a.State == ApprovalRequest.Pending && a.TargetKey.StartsWith("position:"))
                .Select(a => a.TargetKey).ToListAsync()).Select(k => Guid.Parse(k["position:".Length..])).ToHashSet();
            var touched = (await db.SparePartConditionHistory.AsNoTracking().Where(h => h.Source != "qcWorkbook" && h.Source != "rtgWorkbook")
                .Select(h => h.PartPositionId).Distinct().ToListAsync()).ToHashSet();
            var used = new HashSet<Guid>();
            async Task<JsonElement> RowAsync(Guid equipment, Guid position) =>
                (await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={equipment}&positionId={position}", admin))).GetProperty("rows")[0];
            // Free serialized workbook parts of one crane (no pending approval, nothing recorded in the app), by a view predicate.
            async Task<(Guid Equipment, JsonElement Row)> PickAsync(string code, Func<JsonElement, bool> predicate)
            {
                var equipment = await database.EquipmentIdAsync(code);
                var rows = (await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={equipment}", admin))).GetProperty("rows").EnumerateArray()
                    .Where(r => r.GetProperty("position").GetProperty("kind").GetString() == PositionKinds.Serialized
                        && r.GetProperty("currentInstallationId").ValueKind == JsonValueKind.Null && r.GetProperty("rightCard").GetProperty("basis").GetString() == "default")
                    .OrderBy(r => r.GetProperty("flag").GetString() == "overdue" ? 0 : 1).ToList();
                var row = rows.First(r =>
                {
                    var id = r.GetProperty("position").GetProperty("id").GetGuid();
                    return !pending.Contains(id) && !touched.Contains(id) && !used.Contains(id) && predicate(r);
                });
                used.Add(row.GetProperty("position").GetProperty("id").GetGuid());
                return (equipment, row);
            }
            static Guid Pid(JsonElement row) => row.GetProperty("position").GetProperty("id").GetGuid();
            static string Ver(JsonElement row) => row.GetProperty("version").GetString()!;
            static bool Replaced(JsonElement r) => r.GetProperty("condition").GetString() == "replaced" && r.GetProperty("predictionSource").GetString() == "workbook";
            static bool Original(JsonElement r) => r.GetProperty("condition").GetString() == "original" && r.GetProperty("fittedOn").ValueKind == JsonValueKind.String;
            string Base(Guid equipment, JsonElement row) => $"{A}/equipment/{equipment}/positions/{Pid(row)}/spare-part";
            object Replacement(JsonElement row, string date, string remarks = "U2ab replacement remark") => new
            {
                version = Ver(row), expectedCurrentInstallationId = (Guid?)null, replacedOn = date, itemDescription = "U2ab item", brand = "U2ab brand",
                modelOrPartNumber = (string?)null, serialNumber = "U2AB-1", removedItemKnown = false, removedItemDescription = (string?)null, removedItemSerial = (string?)null,
                quantity = 1, uom = "ea", remarks,
            };
            async Task RecordAndVoidAsync(Guid equipment, JsonElement row)
            {
                var recorded = await w.Api.Ok(w.Api.Post($"{Base(equipment, row)}/record-replacement", Replacement(row, BusinessDate.Text(today.AddDays(-5))!)));
                Assert.Equal("replaced", recorded.GetProperty("condition").GetString());
                Assert.Equal("U2ab brand", recorded.GetProperty("brand").GetString());
                Assert.Equal(JsonValueKind.String, recorded.GetProperty("currentInstallationId").ValueKind);
                var voided = await w.Api.Ok(w.Api.Post($"{Base(equipment, row)}/void-latest", new { version = Ver(recorded), reason = "U2ab: entered on the wrong part" }, asUser: admin));
                Assert.Equal(State(row), State(voided));
            }
            async Task JobAndCorrectionVoidAsync(Guid equipment, JsonElement row)
            {
                var job = await w.CreateJobAsync(equipment, title: "U2ab replacement on a workbook part (synthetic)");
                var completed = await w.CompletedAsync(job, Work.Today, Work.Line(Pid(row), Work.Today, item: "U2ab job item", manufacturer: "U2ab job brand"));
                var replaced = await RowAsync(equipment, Pid(row));
                Assert.Equal(("replaced", "U2ab job brand"), (replaced.GetProperty("condition").GetString(), replaced.GetProperty("brand").GetString()));
                var line = completed.GetProperty("lines")[0];
                var corrected = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Work.Id(completed)}/corrections", new
                {
                    version = Work.Version(completed), reason = "U2ab: the line was entered on the wrong part", job = new { kind = "repair" },
                    voidLines = new[] { new { lineId = line.GetProperty("id").GetString(), lineVersion = line.GetProperty("version").GetString() } },
                }, asUser: admin));
                Assert.Single(corrected.GetProperty("job").GetProperty("corrections").EnumerateArray());
                Assert.Equal(State(row), State(await RowAsync(equipment, Pid(row))));
            }

            // ================= F1: register void and job-correction void on QC and RTG workbook parts restore the workbook state in place.
            var qcVoid = await PickAsync("QC05", Replaced);
            var qcJob = await PickAsync("QC05", Replaced);
            var qcRemark = await PickAsync("QC05", Replaced);
            var qcLegacy = await PickAsync("QC05", Replaced);
            var rtgVoid = await PickAsync("RTG05", Original);
            var rtgJob = await PickAsync("RTG05", Replaced);
            Assert.Equal("overdue", qcVoid.Row.GetProperty("flag").GetString());
            Assert.True(qcVoid.Row.GetProperty("shownInRightCard").GetBoolean());
            var auditsBefore = await db.AuditEntries.CountAsync(a => a.Action == "sparepart.workbookRestore");
            await RecordAndVoidAsync(qcVoid.Equipment, qcVoid.Row);
            await RecordAndVoidAsync(rtgVoid.Equipment, rtgVoid.Row);
            await JobAndCorrectionVoidAsync(qcJob.Equipment, qcJob.Row);
            await JobAndCorrectionVoidAsync(rtgJob.Equipment, rtgJob.Row);
            Assert.Equal(auditsBefore + 4, await db.AuditEntries.CountAsync(a => a.Action == "sparepart.workbookRestore"));
            // Every history row stays: the app record and the correction that voided it.
            var (qcVoidId, rtgJobId) = (Pid(qcVoid.Row), Pid(rtgJob.Row));
            Assert.Equal(["registerReplacement", "correction"], await db.SparePartConditionHistory.AsNoTracking()
                .Where(h => h.PartPositionId == qcVoidId && h.Source != "qcWorkbook").OrderBy(h => h.Revision).Select(h => h.Source).ToListAsync());
            Assert.Equal(["jobCompletion", "correction"], await db.SparePartConditionHistory.AsNoTracking()
                .Where(h => h.PartPositionId == rtgJobId && h.Source != "rtgWorkbook").OrderBy(h => h.Revision).Select(h => h.Source).ToListAsync());

            // An app remark entered with Edit remarks stays after the restore (D-506); the rest is the workbook's.
            var remarked = await w.Api.Ok(w.Api.Post($"{Base(qcRemark.Equipment, qcRemark.Row)}/remarks", new { version = Ver(qcRemark.Row), remarks = "U2ab app remark" }));
            await RecordAndVoidAsync(qcRemark.Equipment, remarked);
            var afterRemark = await RowAsync(qcRemark.Equipment, Pid(qcRemark.Row));
            Assert.Equal("U2ab app remark", afterRemark.GetProperty("remarks").GetString());
            Assert.Equal(qcRemark.Row.GetProperty("brand").ToString(), afterRemark.GetProperty("brand").ToString());

            // A part voided before this repair (state blank, as the old void left it) is workbook-owned again: the import refreshes it.
            var legacyRecorded = await w.Api.Ok(w.Api.Post($"{Base(qcLegacy.Equipment, qcLegacy.Row)}/record-replacement", Replacement(qcLegacy.Row, BusinessDate.Text(today.AddDays(-3))!)));
            await w.Api.Ok(w.Api.Post($"{Base(qcLegacy.Equipment, qcLegacy.Row)}/void-latest", new { version = Ver(legacyRecorded), reason = "U2ab: legacy void" }, asUser: admin));
            var legacyId = Pid(qcLegacy.Row);
            await db.SparePartConditions.Where(c => c.PartPositionId == legacyId).ExecuteUpdateAsync(u => u.SetProperty(c => c.Condition, (string?)null)
                .SetProperty(c => c.ReplacedOn, (DateOnly?)null).SetProperty(c => c.Brand, (string?)null).SetProperty(c => c.SerialNumber, (string?)null)
                .SetProperty(c => c.Remarks, "U2ab replacement remark"));
            var blank = await RowAsync(qcLegacy.Equipment, legacyId);
            Assert.Equal((JsonValueKind.Null, false), (blank.GetProperty("condition").ValueKind, blank.GetProperty("shownInRightCard").GetBoolean()));

            var qcImport = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("imported", qcImport.Outcome);
            Assert.Equal(1, qcImport.Equipment.Single(e => e.Code == "QC05").Refreshed);
            Assert.All(qcImport.Equipment.Where(e => e.Code != "QC05"), e => Assert.Equal(0, e.Refreshed));
            var rtgImport = await new RtgPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("unchanged", rtgImport.Outcome);
            Assert.All(rtgImport.Equipment, e => Assert.Equal(0, e.Refreshed));
            foreach (var (equipment, row) in new[] { qcVoid, qcJob, qcLegacy, rtgVoid, rtgJob })
                Assert.Equal(State(row), State(await RowAsync(equipment, Pid(row))));
            Assert.Equal("U2ab app remark", (await RowAsync(qcRemark.Equipment, Pid(qcRemark.Row))).GetProperty("remarks").GetString());
            Assert.Equal("unchanged", (await new QcPartImporter(db, Clock).ImportAsync(default)).Outcome);
            Assert.Equal("unchanged", (await new RtgPartImporter(db, Clock).ImportAsync(default)).Outcome);

            // ================= Repair-U2ab2 N1 (D-520): a void returns the row to its state just before the voided entry. An Edit current data
            // made before it comes back (register void and job-correction void), and so does a manual next date the replacement cleared.
            async Task<string?> RestoredFromAsync(Guid position) =>
                await db.AuditEntries.AsNoTracking().Where(a => a.Action == "sparepart.workbookRestore" && a.EntityId == position.ToString())
                    .OrderByDescending(a => a.OccurredUtc).Select(a => a.AfterJson).FirstAsync() is { } after
                    ? JsonDocument.Parse(after).RootElement.GetProperty("restoredFrom").GetString() : null;
            async Task<JsonElement> AmendAsync(Guid equipment, JsonElement row)
            {
                var fittedOn = DateOnly.Parse(row.GetProperty("fittedOn").GetString()!);
                var amended = await w.Api.Ok(w.Api.Post($"{Base(equipment, row)}/amend", new
                {
                    version = Ver(row), reason = "U2ab2: verified at the crane", currentItemOn = BusinessDate.Text(fittedOn.AddDays(-60)), brand = "U2ab2 amended brand",
                    serialNumber = "U2AB2-SN",
                }, asUser: admin));
                Assert.Equal(("U2ab2 amended brand", BusinessDate.Text(fittedOn.AddDays(-60))), (amended.GetProperty("brand").GetString(), amended.GetProperty("fittedOn").GetString()));
                return amended;
            }
            var amendVoid = await PickAsync("QC05", Replaced);
            var amendedQc = await AmendAsync(amendVoid.Equipment, amendVoid.Row);
            var amendedOn = DateOnly.Parse(amendedQc.GetProperty("fittedOn").GetString()!);
            var amendRecorded = await w.Api.Ok(w.Api.Post($"{Base(amendVoid.Equipment, amendVoid.Row)}/record-replacement", Replacement(amendedQc, BusinessDate.Text(amendedOn.AddDays(30))!)));
            Assert.Equal(BusinessDate.Text(amendedOn.AddDays(30)), amendRecorded.GetProperty("replacedOn").GetString());
            var amendVoided = await w.Api.Ok(w.Api.Post($"{Base(amendVoid.Equipment, amendVoid.Row)}/void-latest", new { version = Ver(amendRecorded), reason = "U2ab2: wrong part" }, asUser: admin));
            Assert.Equal(State(amendedQc), State(amendVoided));
            Assert.Equal("U2AB2-SN", amendVoided.GetProperty("serialNumber").GetString());
            Assert.Equal("amend", await RestoredFromAsync(Pid(amendVoid.Row)));

            var amendJob = await PickAsync("RTG05", Replaced);
            var amendedRtg = await AmendAsync(amendJob.Equipment, amendJob.Row);
            var amendJobId = await w.CreateJobAsync(amendJob.Equipment, title: "U2ab2 replacement after an amendment (synthetic)");
            var amendCompleted = await w.CompletedAsync(amendJobId, Work.Today, Work.Line(Pid(amendJob.Row), Work.Today, item: "U2ab2 job item", manufacturer: "U2ab2 job brand"));
            var amendLine = amendCompleted.GetProperty("lines")[0];
            await w.Api.Ok(w.Api.Post($"{A}/jobs/{Work.Id(amendCompleted)}/corrections", new
            {
                version = Work.Version(amendCompleted), reason = "U2ab2: the line was entered on the wrong part", job = new { kind = "repair" },
                voidLines = new[] { new { lineId = amendLine.GetProperty("id").GetString(), lineVersion = amendLine.GetProperty("version").GetString() } },
            }, asUser: admin));
            Assert.Equal(State(amendedRtg), State(await RowAsync(amendJob.Equipment, Pid(amendJob.Row))));
            Assert.Equal("amend", await RestoredFromAsync(Pid(amendJob.Row)));

            // A manual next date set before the replacement (cleared by it) is in force again after the void; the rest is the workbook's.
            var manualPart = await PickAsync("QC05", Replaced);
            var manualOn = DateOnly.Parse(manualPart.Row.GetProperty("replacedOn").GetString()!).AddDays(10);
            var manualRow = await w.Api.Ok(w.Api.Post($"{Base(manualPart.Equipment, manualPart.Row)}/change-next-replacement",
                new { version = Ver(manualPart.Row), nextReplacementOn = BusinessDate.Text(manualOn), reason = "U2ab2: window set" }, asUser: admin));
            Assert.Equal((BusinessDate.Text(manualOn), "manual"), (manualRow.GetProperty("nextPredictedReplacement").GetString(), manualRow.GetProperty("predictionSource").GetString()));
            var manualRecorded = await w.Api.Ok(w.Api.Post($"{Base(manualPart.Equipment, manualPart.Row)}/record-replacement", Replacement(manualRow, BusinessDate.Text(today.AddDays(-5))!)));
            Assert.NotEqual("manual", manualRecorded.GetProperty("predictionSource").GetString());
            var manualVoided = await w.Api.Ok(w.Api.Post($"{Base(manualPart.Equipment, manualPart.Row)}/void-latest", new { version = Ver(manualRecorded), reason = "U2ab2: wrong part" }, asUser: admin));
            Assert.Equal(State(manualRow), State(manualVoided));
            Assert.Equal("workbook", await RestoredFromAsync(Pid(manualPart.Row)));

            // Imports leave all three as they are: the amended parts stay app-owned (D-506), the manual-date part keeps the workbook values.
            Assert.Equal("unchanged", (await new QcPartImporter(db, Clock).ImportAsync(default)).Outcome);
            Assert.Equal("unchanged", (await new RtgPartImporter(db, Clock).ImportAsync(default)).Outcome);
            foreach (var (equipment, row, expectedRow) in new[] { (amendVoid.Equipment, amendVoid.Row, amendedQc), (amendJob.Equipment, amendJob.Row, amendedRtg),
                         (manualPart.Equipment, manualPart.Row, manualRow) })
                Assert.Equal(State(expectedRow), State(await RowAsync(equipment, Pid(row))));

            // ================= F2: register and job writes follow the workbook history; a Baseline never replaces a recorded condition.
            var replaced = await PickAsync("QC06", Replaced);
            var original = await PickAsync("QC06", Original);
            var corrected = await PickAsync("QC06", Original);
            var jobPart = await PickAsync("QC06", Replaced);
            var rtgOriginal = await PickAsync("RTG06", Original);
            var lastReplacement = DateOnly.Parse(replaced.Row.GetProperty("replacedOn").GetString()!);
            async Task RefusedAsync(Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> call, HttpStatusCode status, string code)
            {
                var (s, body, _) = await call;
                Assert.True(s == status && HttpApi.Code(body) == code, $"{(int)s} {body}");
            }
            // Repair-U2ac (D-528, revises D-515): an earlier date needs a reason for every role (an approval request, or an Admin records
            // it directly; tested in RepairU2ac); without one nothing changes.
            await RefusedAsync(w.Api.Post($"{Base(replaced.Equipment, replaced.Row)}/record-replacement", Replacement(replaced.Row, BusinessDate.Text(lastReplacement.AddDays(-1))!)),
                (HttpStatusCode)422, "approval_reason_required");
            await RefusedAsync(w.Api.Post($"{Base(replaced.Equipment, replaced.Row)}/record-replacement", Replacement(replaced.Row, BusinessDate.Text(lastReplacement.AddDays(-1))!), asUser: admin),
                (HttpStatusCode)422, "approval_reason_required");
            await RefusedAsync(w.Api.Post($"{Base(replaced.Equipment, replaced.Row)}/record-original", new { version = Ver(replaced.Row), itemDescription = "U2ab original" }),
                HttpStatusCode.Conflict, "condition_already_recorded");
            await RefusedAsync(w.Api.Post($"{Base(rtgOriginal.Equipment, rtgOriginal.Row)}/record-original", new { version = Ver(rtgOriginal.Row), itemDescription = "U2ab original" }, asUser: admin),
                HttpStatusCode.Conflict, "condition_already_recorded");
            Assert.Equal(State(replaced.Row), State(await RowAsync(replaced.Equipment, Pid(replaced.Row))));
            // The same date as the workbook's last replacement is allowed.
            var same = await w.Api.Ok(w.Api.Post($"{Base(replaced.Equipment, replaced.Row)}/record-replacement", Replacement(replaced.Row, BusinessDate.Text(lastReplacement)!)));
            Assert.Equal(BusinessDate.Text(lastReplacement), same.GetProperty("replacedOn").GetString());

            // An Original part: not before its fitted (commissioning) date; after it, allowed. Repair-U2ac2 (D-533): a back-dated date before
            // the equipment's Commissioned on (here the Original's fitted date) is refused for every role, before the reason check.
            var fitted = DateOnly.Parse(original.Row.GetProperty("fittedOn").GetString()!);
            await RefusedAsync(w.Api.Post($"{Base(original.Equipment, original.Row)}/record-replacement", Replacement(original.Row, BusinessDate.Text(fitted.AddDays(-1))!)),
                (HttpStatusCode)422, "replacement_before_commissioning");
            await w.Api.Ok(w.Api.Post($"{Base(original.Equipment, original.Row)}/record-replacement", Replacement(original.Row, BusinessDate.Text(fitted.AddDays(1))!)));

            // A genuine back-dated correction goes through the Admin correction path (D-479..D-485): after the current date is corrected
            // earlier, a replacement between the corrected and the workbook date is accepted.
            var correctedFitted = DateOnly.Parse(corrected.Row.GetProperty("fittedOn").GetString()!);
            var amended = await w.Api.Ok(w.Api.Post($"{Base(corrected.Equipment, corrected.Row)}/amend", new
            {
                version = Ver(corrected.Row), reason = "U2ab: fitted earlier than the list says", currentItemOn = BusinessDate.Text(correctedFitted.AddDays(-60)),
            }, asUser: admin));
            Assert.Equal(BusinessDate.Text(correctedFitted.AddDays(-60)), amended.GetProperty("fittedOn").GetString());
            await w.Api.Ok(w.Api.Post($"{Base(corrected.Equipment, corrected.Row)}/record-replacement", Replacement(amended, BusinessDate.Text(correctedFitted.AddDays(-30))!)));

            // A job replacement line on a workbook part takes the same rule (shared InstallationEngine path); a non-Admin completion is
            // refused and pointed to the register's approval request (D-528).
            var jobLast = DateOnly.Parse(jobPart.Row.GetProperty("replacedOn").GetString()!);
            var job = await w.CreateJobAsync(jobPart.Equipment, title: "U2ab back-dated line (synthetic)");
            var (status, body, _) = await w.CompleteAsync(job, Work.Today, [Work.Line(Pid(jobPart.Row), BusinessDate.Text(jobLast.AddDays(-1))!)]);
            Assert.True(status == HttpStatusCode.Conflict && HttpApi.Code(body) == "out_of_order_installation", $"{(int)status} {body}");
            Assert.True(body.GetProperty("approvalAvailable").GetBoolean());
            Assert.Equal(State(jobPart.Row), State(await RowAsync(jobPart.Equipment, Pid(jobPart.Row))));
            await w.CompletedAsync(await w.JobAsync(job), Work.Today, Work.Line(Pid(jobPart.Row), BusinessDate.Text(jobLast < today ? jobLast.AddDays(1) : today)!));

            // Record Original stays available where no condition is recorded (a workbook row without dates).
            var notRecorded = await db.PartPositions.AsNoTracking().Where(p => p.ComponentWorkbookRow != null && p.State == PositionStates.Active && p.IsMajorSparePart
                    && p.PositionKind == PositionKinds.Serialized && !db.SparePartConditions.Any(c => c.PartPositionId == p.Id && c.Condition != null))
                .Select(p => new { p.Id, p.EquipmentId }).FirstAsync();
            var blankRow = await RowAsync(notRecorded.EquipmentId, notRecorded.Id);
            var recordedOriginal = await w.Api.Ok(w.Api.Post($"{A}/equipment/{notRecorded.EquipmentId}/positions/{notRecorded.Id}/spare-part/record-original",
                new { version = blankRow.GetProperty("version").ValueKind == JsonValueKind.String ? Ver(blankRow) : null, itemDescription = "U2ab original" }));
            Assert.Equal("original", recordedOriginal.GetProperty("condition").GetString());

            // ================= F3: the Fleet overdue figure equals the register's flags (C# build of every available row).
            db.ChangeTracker.Clear();
            var register = new SparePartRegister(db, Clock, new InstallationEngine(db));
            var equipmentIds = await db.Equipment.AsNoTracking().Select(e => e.Id).ToListAsync();
            var positions = await db.PartPositions.AsNoTracking().Where(p => p.State == PositionStates.Active && p.IsMajorSparePart).Select(p => p.Id).ToListAsync();
            Assert.True(positions.Count >= 4774 + 7544);
            var expected = (await register.RowsForPositionsAsync(positions, default)).Where(r => r.Available && r.Flag == "overdue")
                .GroupBy(r => r.EquipmentId).ToDictionary(g => g.Key, g => g.Count());
            var counted = await register.OverdueCountsAsync(equipmentIds, default);
            Assert.True(expected.Count > 10);
            Assert.Equal(expected.OrderBy(x => x.Key), counted.OrderBy(x => x.Key));
            var fleet = await w.Api.Ok(w.Api.Get($"{A}/fleet", admin));
            var fleetItems = fleet.GetProperty("groups").EnumerateArray().SelectMany(g => g.GetProperty("items").EnumerateArray())
                .ToDictionary(i => i.GetProperty("id").GetGuid(), i => i.GetProperty("overdueParts").GetInt32());
            Assert.All(fleetItems, item => Assert.Equal(expected.GetValueOrDefault(item.Key), item.Value));
            var active = await db.Equipment.AsNoTracking().Where(e => e.Lifecycle == Lifecycles.Active).Select(e => e.Id).ToListAsync();
            Assert.Equal(active.Sum(id => expected.GetValueOrDefault(id)), fleet.GetProperty("totals").GetProperty("sparePartsOverdue").GetInt32());
            // The Jobs list for one crane flags the same parts.
            var qc05 = await database.EquipmentIdAsync("QC05");
            Assert.Equal(expected.GetValueOrDefault(qc05),
                (await w.Api.Ok(w.Api.Get($"{A}/spare-parts?equipmentId={qc05}&flag=overdue", admin))).GetProperty("rows").GetArrayLength());

            // ================= F4: the unfiltered spare-part export is the whole register in one file.
            var listed = (await w.Api.Ok(w.Api.Get($"{A}/spare-parts", admin))).GetProperty("counts").GetProperty("total").GetInt32();
            Assert.True(listed >= 4774 + 7544 && listed <= Infrastructure.Exports.ExportService.SpareMaxRows);
            var export = await w.Api.Get($"{A}/exports/spare-parts.xlsx", admin);
            Assert.Equal(HttpStatusCode.OK, export.Status);
            Assert.True((await export.Raw.Content.ReadAsByteArrayAsync()).Length > 100_000);
            var audit = await db.AuditEntries.AsNoTracking().Where(a => a.Action == "export.generate" && a.EntityId == "spare-parts")
                .OrderByDescending(a => a.OccurredUtc).Select(a => a.AfterJson).FirstAsync();
            using (var json = JsonDocument.Parse(audit!)) Assert.Equal(listed, json.RootElement.GetProperty("rows").GetInt32());
        }
        finally { storage.Delete(recursive: true); }
    }
}
