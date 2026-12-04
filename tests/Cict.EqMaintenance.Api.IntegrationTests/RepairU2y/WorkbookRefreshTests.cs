using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2y;

/// <summary>
/// Repair-U2y step 2 (U2-C58 / U2-C59, D-504..D-510): the 03_12 QC / RTG lists. A matched workbook row gets the workbook facts again on
/// every import (D-506), without touching what someone recorded in the app; a part with a pending approval is held. The QC import sets
/// the QC commissioning dates once per asset (D-507). The QC preview counts the model-part remaps without writing (R1, D-508) and a mesh
/// whose position stays in use is never taken (R2, D-509).
/// </summary>
public sealed class WorkbookRefreshTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string LeftMesh = "trolley.rail.short-rail.left";
    private const string RightMesh = "trolley.rail.short-rail.right";
    private const string HingeMesh = "trolley.rail.hinge-joint";

    private static RemapFacts Facts(bool stored = true, bool ownEntry = true, bool bound = false, bool targetEntry = true, bool targetPosition = true,
        bool claimed = false, bool keeps = false, bool positionNodes = true, bool sameSub = true) =>
        new(stored, ownEntry, bound, targetEntry, targetPosition, claimed, keeps, positionNodes, sameSub);

    public static TheoryData<string, string?> RemapCases => new()
    {
        { "swap with a retired owner", null },
        { "move onto an unbound mesh", null },
        { "new position", "notBound" },
        { "row without an entry", "notBound" },
        { "already bound", "alreadyBound" },
        { "target entry without a position", "targetWithoutPosition" },
        { "owner claimed by a row", "ownerClaimedByRow" },
        { "active owner", "activeOwner" },
        { "not a position node", "notPositionNode" },
        { "sub mechanism mismatch", "subMechanismMismatch" },
    };

    [Theory]
    [MemberData(nameof(RemapCases))]
    public void Remap_skip_reasons_cover_every_branch(string name, string? expected)
    {
        var facts = name switch
        {
            "swap with a retired owner" => Facts(),
            "move onto an unbound mesh" => Facts(targetEntry: false, targetPosition: false),
            "new position" => Facts(stored: false),
            "row without an entry" => Facts(ownEntry: false),
            "already bound" => Facts(bound: true),
            "target entry without a position" => Facts(targetPosition: false),
            "owner claimed by a row" => Facts(claimed: true, keeps: true),
            "active owner" => Facts(keeps: true),
            "not a position node" => Facts(positionNodes: false, sameSub: false),
            "sub mechanism mismatch" => Facts(sameSub: false),
            _ => throw new ArgumentOutOfRangeException(nameof(name)),
        };
        Assert.Equal(expected, PartWorkbookImporter.RemapSkipReason(facts));
        // An unbound mesh has no owner, so ownership flags never block a move.
        if (name == "move onto an unbound mesh") Assert.Null(PartWorkbookImporter.RemapSkipReason(Facts(targetEntry: false, targetPosition: false, keeps: true)));
    }

    [Theory]
    [InlineData("QC01", "2013-02-01")]
    [InlineData("QC12", "2013-02-01")]
    [InlineData("QC13", "2019-02-01")]
    [InlineData("QC14", "2019-02-01")]
    [InlineData("QC15", null)]
    [InlineData("QC00", null)]
    [InlineData("RTG01", null)]
    public void Qc_commissioning_dates_follow_D487_as_amended(string code, string? expected) =>
        Assert.Equal(expected, BusinessDate.Text(PartWorkbookImporter.QcCommissionedOn(code)));

    private sealed record Part(Guid Id, Guid Equipment, string Name, int Row, decimal? Life, DateOnly? FittedOn, DateOnly? ReplacedOn, string Kind);

    private static JsonElement Report(object preview) => JsonSerializer.SerializeToElement(preview, JsonOptions);
    private static JsonElement Crane(JsonElement report, string code) =>
        report.GetProperty("equipment").EnumerateArray().Single(e => e.GetProperty("code").GetString() == code);
    private static int Count(JsonElement crane, string name) => crane.TryGetProperty(name, out var value) ? value.GetInt32() : 0;

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Repeat_import_refreshes_workbook_facts_keeps_user_data_sets_commissioning_and_counts_remaps()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2y2-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2y2-test", default);

            // D-507: a fresh seed carries the QC commissioning dates and one marker per QC.
            var qcCodes = Enumerable.Range(1, 14).Select(n => $"QC{n:00}").ToArray();
            var qcIds = new Dictionary<string, Guid>();
            foreach (var code in qcCodes) qcIds[code] = await database.EquipmentIdAsync(code);
            var dates = await db.Equipment.AsNoTracking().Where(e => qcIds.Values.Contains(e.Id)).ToDictionaryAsync(e => e.Code, e => e.CommissionedOn);
            Assert.All(qcCodes, code => Assert.Equal(PartWorkbookImporter.QcCommissionedOn(code), dates[code]));
            var markers = await db.AuditEntries.AsNoTracking().Where(a => a.Action == PartWorkbookImporter.CommissionAction).ToListAsync();
            // Repair-U2y step 3 (D-523): the RTG import writes RTG markers too (ImportHoldTests); here the QC ones.
            Assert.Equal(qcIds.Values.Order(), markers.Select(a => a.EquipmentId!.Value).Where(qcIds.Values.Contains).Order());

            // A fresh seed is already refreshed: nothing to refresh, remap or commission (held parts are the demo approvals).
            var fresh = Report(await new QcPartImporter(db, Clock).PreviewAsync(default));
            Assert.All(fresh.GetProperty("equipment").EnumerateArray(), e => Assert.Equal((0, 0, JsonValueKind.Null),
                (Count(e, "refreshed"), Count(e, "remapped"), e.GetProperty("commissionedOn").ValueKind)));
            var freshRtg = Report(await new RtgPartImporter(db, Clock).PreviewAsync(default));
            Assert.All(freshRtg.GetProperty("equipment").EnumerateArray(), e => Assert.Equal(0, Count(e, "refreshed")));
            var heldBefore = Count(Crane(fresh, "QC03"), "held");

            // ---- Setup: the user's own records on QC03 (a non-demo user, so the import treats them as app records) ----
            var admin = await database.AddUserAsync(EqRoles.Admin);
            var user = new ActorContext(admin.Binding, admin.Subject, "u2y2-test");
            var register = new SparePartRegister(db, Clock, new InstallationEngine(db));
            var qc03 = qcIds["QC03"];
            var pendingTargets = (await db.ApprovalRequests.AsNoTracking().Where(a => a.State == ApprovalRequest.Pending && a.TargetKey.StartsWith("position:"))
                .Select(a => a.TargetKey).ToListAsync()).Select(k => Guid.Parse(k["position:".Length..])).ToHashSet();
            var userRecorded = await db.SparePartConditionHistory.AsNoTracking().Where(h => h.EquipmentId == qc03 && h.Source != "qcWorkbook")
                .Select(h => h.PartPositionId).Distinct().ToListAsync();
            var parts = await db.PartPositions.AsNoTracking()
                .Where(p => p.EquipmentId == qc03 && p.ComponentWorkbookRow != null && p.State == PositionStates.Active && p.IsMajorSparePart)
                .OrderBy(p => p.ComponentWorkbookRow)
                .Select(p => new Part(p.Id, p.EquipmentId, p.DisplayName, p.ComponentWorkbookRow!.Value, p.ComponentLifeMonths, p.ComponentWorkbookFittedOn,
                    p.ComponentWorkbookReplacedOn, p.PositionKind)).ToListAsync();
            var free = parts.Where(p => !pendingTargets.Contains(p.Id) && !userRecorded.Contains(p.Id) && p.Life != 99m).ToList();
            var originals = free.Where(p => p.ReplacedOn is null && p.FittedOn is not null && p.Kind == PositionKinds.Serialized).ToList();
            var orig = originals[0];
            var repl = free.First(p => p.ReplacedOn is not null);
            var (userRepl, userSched, userRemark, userAmend, heldPart) = (originals[1], originals[2], originals[3], originals[4], originals[5]);
            var tested = new[] { orig, repl, userRepl, userSched, userRemark, userAmend, heldPart };
            var workbookConditions = await db.SparePartConditions.AsNoTracking().Where(c => tested.Select(p => p.Id).Contains(c.PartPositionId))
                .ToDictionaryAsync(c => c.PartPositionId);
            Assert.Equal("original", workbookConditions[orig.Id].Condition);
            Assert.Equal("replaced", workbookConditions[repl.Id].Condition);
            async Task<List<(Guid Id, DateTime Occurred, string? Reason, string? After)>> WorkbookEventsAsync(Guid id) =>
                (await db.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == id && h.Source == "qcWorkbook").OrderBy(h => h.Revision)
                    .Select(h => new { h.Id, h.OccurredUtc, h.Reason, h.AfterJson }).ToListAsync()).Select(h => (h.Id, h.OccurredUtc, h.Reason, h.AfterJson)).ToList();
            var events = new Dictionary<Guid, List<(Guid Id, DateTime Occurred, string? Reason, string? After)>>();
            foreach (var part in tested) events[part.Id] = await WorkbookEventsAsync(part.Id);
            // D-505: a commissioning Original event; its remark never becomes the current remark.
            Assert.Contains(events[orig.Id], e => e.After!.Contains("\"condition\":\"original\"", StringComparison.Ordinal));

            async Task<string> VersionAsync(Guid id)
            {
                db.ChangeTracker.Clear();
                var view = JsonSerializer.SerializeToElement((await register.RowsForPositionsAsync([id], default)).Single().View, JsonOptions);
                return view.GetProperty("version").GetString()!;
            }
            var today = BusinessDate.Today(Clock);
            var replacedOn = today.AddDays(-10);
            await register.RecordReplacementAsync(user, qc03, userRepl.Id, new RecordReplacement(await VersionAsync(userRepl.Id), null, BusinessDate.Text(replacedOn),
                "U2y2 bearing", "User brand", null, null, false, null, null, null, null, "User replacement remark"), default);
            await register.ChangeScheduleAsync(user, qc03, userSched.Id, new ChangeNextReplacement(await VersionAsync(userSched.Id), "2035-06-01", null, "U2y2 manual date"), default);
            await register.RemarksAsync(user, qc03, userRemark.Id, new EditRemarks(await VersionAsync(userRemark.Id), "U2y2 user remark"), default);
            await register.AmendAsync(user, qc03, userAmend.Id, new AmendCurrent(await VersionAsync(userAmend.Id), null, "Amended brand", null, null,
                "U2y2 correction", "2014-03-01"), default);
            db.ChangeTracker.Clear();
            var appRows = await db.SparePartConditions.AsNoTracking().Where(c => tested.Select(p => p.Id).Contains(c.PartPositionId)).ToDictionaryAsync(c => c.PartPositionId);

            // ---- Setup: the state an older workbook import left (02_12: no commissioning Original, other facts) ----
            var testedIds = tested.Select(p => p.Id).ToArray();
            await db.PartPositions.Where(p => testedIds.Contains(p.Id)).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentLifeMonths, 99m));
            await db.PartPositions.Where(p => p.Id == orig.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentWorkbookFittedOn, (DateOnly?)null)
                .SetProperty(p => p.ComponentWorkbookDueOn, new DateOnly(2030, 1, 1)));
            await db.SparePartConditionHistory.Where(h => h.PartPositionId == orig.Id && h.Source == "qcWorkbook").ExecuteDeleteAsync();
            await db.SparePartConditions.Where(c => c.PartPositionId == orig.Id).ExecuteUpdateAsync(u => u.SetProperty(c => c.Condition, (string?)null)
                .SetProperty(c => c.Brand, "Old brand").SetProperty(c => c.Remarks, "Commissioning date (D-487)"));
            await db.SparePartConditions.Where(c => c.PartPositionId == repl.Id).ExecuteUpdateAsync(u => u.SetProperty(c => c.Brand, "Old brand")
                .SetProperty(c => c.Remarks, "Old remark"));
            await db.PartPositions.Where(p => p.Id == repl.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentSpecification, "Old spec"));
            var enriched = events[repl.Id][^1].Id;
            await db.SparePartConditionHistory.Where(h => h.Id == enriched).ExecuteUpdateAsync(u => u.SetProperty(h => h.Reason, "Old reason"));
            await db.SparePartConditions.Where(c => c.PartPositionId == userSched.Id || c.PartPositionId == userRemark.Id)
                .ExecuteUpdateAsync(u => u.SetProperty(c => c.Brand, "Old brand"));
            var approval = new ApprovalRequest { Id = Guid.CreateVersion7(), Section = "EQ", Operation = "sparepart.condition", TargetKey = $"position:{heldPart.Id}",
                TargetId = heldPart.Id, EquipmentId = qc03, TargetVersion = "u2y2", Label = "U2y2 held part", Reason = "U2y2 pending request",
                RequestedById = admin.Binding, RequestedUtc = DateTime.UtcNow };
            db.ApprovalRequests.Add(approval);
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();

            // ---- Setup: commissioning (QC05 from an existing database without the marker, QC06 edited by an Admin after it) ----
            await db.AuditEntries.Where(a => a.Action == PartWorkbookImporter.CommissionAction && a.EquipmentId == qcIds["QC05"]).ExecuteDeleteAsync();
            await db.Equipment.Where(e => e.Id == qcIds["QC05"]).ExecuteUpdateAsync(u => u.SetProperty(e => e.CommissionedOn, new DateOnly(2010, 5, 5)));
            await db.Equipment.Where(e => e.Id == qcIds["QC06"]).ExecuteUpdateAsync(u => u.SetProperty(e => e.CommissionedOn, new DateOnly(2014, 3, 3)));

            // ---- Setup: R2 skip branches (QC07..QC10) and one legacy remap (QC11) on the short-rail meshes ----
            // Repair-U2ae (D-544): the seed moved the QC bindings to scene version 4; these branches start from the version 3 bindings.
            Assert.Equal(14, await RepairU2ae.QcDemoBindings.RestoreVersion3Async(db));
            var bindings = db.EquipmentSceneBindings.Where(b => b.Status == BindingStatuses.Active);
            async Task<(Guid Binding, Guid Version, Dictionary<string, SceneBindingEntry> Entries, Guid Left, Guid Right)> RailsAsync(string code)
            {
                var id = qcIds[code];
                var binding = await bindings.AsNoTracking().SingleAsync(b => b.EquipmentId == id);
                var entries = await db.SceneBindingEntries.AsNoTracking().Where(e => e.BindingId == binding.Id && (e.NodeKey == LeftMesh || e.NodeKey == RightMesh || e.NodeKey == HingeMesh))
                    .ToDictionaryAsync(e => e.NodeKey!);
                var rails = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id && p.ComponentWorkbookRow != null && p.State == PositionStates.Active
                    && (p.DisplayName == "Short rail - left side" || p.DisplayName == "Short rail - right side")).ToDictionaryAsync(p => p.DisplayName, p => p.Id);
                Assert.Equal(rails["Short rail - left side"], entries[LeftMesh].PartPositionId);
                Assert.Equal(rails["Short rail - right side"], entries[RightMesh].PartPositionId);
                return (binding.Id, binding.SceneModelVersionId, entries, rails["Short rail - left side"], rails["Short rail - right side"]);
            }
            Task Pair(Guid first, Guid? firstOwner, Guid second, Guid? secondOwner) => db.SceneBindingEntries.Where(e => e.Id == first || e.Id == second)
                .ExecuteUpdateAsync(u => u.SetProperty(e => e.PartPositionId, e => e.Id == first ? firstOwner : secondOwner).SetProperty(e => e.SubInstanceId, (Guid?)null));

            // QC07 active owner: a user-added major component (it stays active) holds the left mesh; the left rail sits on the hinge mesh.
            var qc07 = await RailsAsync("QC07");
            var qc07Sub = await db.PartPositions.AsNoTracking().Where(p => p.Id == qc07.Left).Select(p => p.ComponentSubAssemblyId!.Value).SingleAsync();
            var added = JsonSerializer.SerializeToElement((await register.AddAsync(user, qcIds["QC07"], new AddSparePart(null, null, null, "notRecorded", null,
                null, "Test brand", null, null, null, qc07Sub, "U2y2 user-added rail", 1, null, 24), default)).Body, JsonOptions).GetProperty("position").GetProperty("id").GetGuid();
            db.ChangeTracker.Clear();
            await Pair(qc07.Entries[HingeMesh].Id, qc07.Left, qc07.Entries[LeftMesh].Id, added);
            // QC08 owner claimed by a row: the left and right rails swapped meshes.
            var qc08 = await RailsAsync("QC08");
            await Pair(qc08.Entries[LeftMesh].Id, qc08.Right, qc08.Entries[RightMesh].Id, qc08.Left);
            // QC09 target without a position: the left mesh entry names a sub mechanism; the left rail sits on the hinge mesh.
            var qc09 = await RailsAsync("QC09");
            var qc09Sub = await db.PartPositions.AsNoTracking().Where(p => p.Id == qc09.Left).Select(p => p.SubInstanceId).SingleAsync();
            var (qc09Hinge, qc09LeftEntry) = (qc09.Entries[HingeMesh].Id, qc09.Entries[LeftMesh].Id);
            await db.SceneBindingEntries.Where(e => e.Id == qc09Hinge || e.Id == qc09LeftEntry).ExecuteUpdateAsync(u => u
                .SetProperty(e => e.PartPositionId, e => e.Id == qc09Hinge ? qc09.Left : null)
                .SetProperty(e => e.SubInstanceId, e => e.Id == qc09Hinge ? null : qc09Sub));
            // QC10 sub mechanism mismatch: the left rail's entry sits on a position node of another sub mechanism (its earlier entry
            // removed in this setup, as every position node is bound on a fresh seed); the left mesh is unbound.
            var qc10 = await RailsAsync("QC10");
            var leftNode = await db.SceneNodes.AsNoTracking().SingleAsync(n => n.SceneModelVersionId == qc10.Version && n.NodeKey == LeftMesh);
            Assert.Equal(SceneNodeKinds.Position, leftNode.Kind);
            var otherNode = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == qc10.Version && n.Kind == SceneNodeKinds.Position
                && n.SubCode != null && n.SubCode != leftNode.SubCode).OrderBy(n => n.NodeKey).Select(n => n.NodeKey).FirstAsync();
            await db.SceneBindingEntries.Where(e => e.BindingId == qc10.Binding && e.NodeKey == otherNode).ExecuteDeleteAsync();
            var qc10Left = qc10.Entries[LeftMesh].Id;
            await db.SceneBindingEntries.Where(e => e.Id == qc10Left).ExecuteUpdateAsync(u => u.SetProperty(e => e.NodeKey, otherNode));
            // QC11 legacy state from before D-503: the left rail on the hinge mesh, the left mesh held by a retired legacy position.
            var qc11 = await RailsAsync("QC11");
            await Pair(qc11.Entries[HingeMesh].Id, qc11.Left, qc11.Entries[LeftMesh].Id, qc11.Entries[HingeMesh].PartPositionId);
            var setupEntries = await db.SceneBindingEntries.AsNoTracking().OrderBy(e => e.Id).Select(e => new { e.Id, e.NodeKey, e.PartPositionId, e.SubInstanceId }).ToListAsync();

            // ---- Preview: read-only counts (R1, D-506, D-507) ----
            var (audits, history) = (await db.AuditEntries.CountAsync(), await db.SparePartConditionHistory.CountAsync());
            var preview = Report(await new QcPartImporter(db, Clock).PreviewAsync(default));
            Assert.Equal((audits, history), (await db.AuditEntries.CountAsync(), await db.SparePartConditionHistory.CountAsync()));
            Assert.Equal(setupEntries, await db.SceneBindingEntries.AsNoTracking().OrderBy(e => e.Id).Select(e => new { e.Id, e.NodeKey, e.PartPositionId, e.SubInstanceId }).ToListAsync());
            Assert.Equal((6, heldBefore + 1), (Count(Crane(preview, "QC03"), "refreshed"), Count(Crane(preview, "QC03"), "held")));
            Assert.Equal((0, events[orig.Id].Count), (fresh.GetProperty("newHistoryEvents").GetInt32(), preview.GetProperty("newHistoryEvents").GetInt32()));
            Assert.Equal("2013-02-01", Crane(preview, "QC05").GetProperty("commissionedOn").GetString());
            Assert.Equal(JsonValueKind.Null, Crane(preview, "QC06").GetProperty("commissionedOn").ValueKind);
            foreach (var code in new[] { "QC07", "QC08", "QC09", "QC10" }) Assert.Equal(0, Count(Crane(preview, code), "remapped"));
            Assert.Equal(1, Count(Crane(preview, "QC11"), "remapped"));
            Assert.All(qcCodes.Except(["QC03"]), code => Assert.Equal(0, Count(Crane(preview, code), "refreshed")));

            // ---- Import ----
            var remaps = await db.AuditEntries.CountAsync(a => a.Action == "scene.binding.remap");
            var userEvents = await db.InstallationEvents.CountAsync(e => e.PartPositionId == userRepl.Id && e.VoidedUtc == null);
            Assert.True(userEvents > 0);
            var imported = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("imported", imported.Outcome);
            var byCode = imported.Equipment.ToDictionary(e => e.Code);
            Assert.All(qcCodes, code => Assert.Equal(
                (Count(Crane(preview, code), "refreshed"), Count(Crane(preview, code), "remapped"), Count(Crane(preview, code), "held"), Crane(preview, code).GetProperty("commissionedOn").GetString()),
                (byCode[code].Refreshed, byCode[code].Remapped, byCode[code].Held, byCode[code].CommissionedOn)));
            Assert.Equal(remaps + 1, await db.AuditEntries.CountAsync(a => a.Action == "scene.binding.remap"));
            db.ChangeTracker.Clear();

            // Workbook facts back on every refreshed part; the held part keeps the older facts.
            var after = await db.PartPositions.AsNoTracking().Where(p => testedIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
            Assert.All(tested.Where(p => p != heldPart), p => Assert.Equal(p.Life, after[p.Id].ComponentLifeMonths));
            Assert.Equal(99m, after[heldPart.Id].ComponentLifeMonths);
            Assert.Equal(orig.FittedOn, after[orig.Id].ComponentWorkbookFittedOn);
            Assert.NotEqual(new DateOnly(2030, 1, 1), after[orig.Id].ComponentWorkbookDueOn);
            Assert.NotEqual("Old spec", after[repl.Id].ComponentSpecification);
            // Workbook history: the missing commissioning Original added once, the old entry enriched in place, nothing duplicated.
            Assert.Equal(events[orig.Id].Select(e => (e.Occurred, e.Reason, e.After)), (await WorkbookEventsAsync(orig.Id)).Select(e => (e.Occurred, e.Reason, e.After)));
            Assert.Equal(events[repl.Id], await WorkbookEventsAsync(repl.Id));
            foreach (var part in new[] { userRepl, userSched, userRemark, userAmend, heldPart }) Assert.Equal(events[part.Id], await WorkbookEventsAsync(part.Id));

            var rows = await db.SparePartConditions.AsNoTracking().Where(c => testedIds.Contains(c.PartPositionId)).ToDictionaryAsync(c => c.PartPositionId);
            object Current(SparePartCondition c) => new { c.Condition, c.ReplacedOn, c.Brand, c.Remarks, c.SerialNumber };
            // Workbook-owned rows take the workbook's current values again (D-505: never a commissioning remark).
            Assert.Equal(Current(workbookConditions[orig.Id]), Current(rows[orig.Id]));
            Assert.Equal(Current(workbookConditions[repl.Id]), Current(rows[repl.Id]));
            Assert.NotEqual("Commissioning date (D-487)", rows[orig.Id].Remarks);
            // User records win: a register replacement, a correction (fitted date and brand) and an app remark stay as recorded.
            Assert.Equal(Current(appRows[userRepl.Id]), Current(rows[userRepl.Id]));
            Assert.Equal(("replaced", replacedOn, "User brand"), (rows[userRepl.Id].Condition, rows[userRepl.Id].ReplacedOn, rows[userRepl.Id].Brand));
            Assert.Equal((new DateOnly(2014, 3, 1), "Amended brand"), (rows[userAmend.Id].CorrectedItemOn, rows[userAmend.Id].Brand));
            Assert.Equal(Current(appRows[userAmend.Id]), Current(rows[userAmend.Id]));
            Assert.Equal("U2y2 user remark", rows[userRemark.Id].Remarks);
            Assert.Equal(workbookConditions[userRemark.Id].Brand, rows[userRemark.Id].Brand);
            // A manual next replacement date is never written by an import; the rest of a schedule-only part is workbook-owned.
            Assert.Equal(new DateOnly(2035, 6, 1), rows[userSched.Id].ManualNextReplacementOn);
            Assert.Equal(workbookConditions[userSched.Id].Brand, rows[userSched.Id].Brand);
            var schedView = JsonSerializer.SerializeToElement((await register.RowsForPositionsAsync([userSched.Id], default)).Single().View, JsonOptions);
            Assert.Equal("2035-06-01", schedView.GetProperty("nextPredictedReplacement").GetString());
            Assert.Equal(userEvents, await db.InstallationEvents.CountAsync(e => e.PartPositionId == userRepl.Id && e.VoidedUtc == null));

            // Commissioning: QC05 set once with a marker, QC06's Admin date kept.
            dates = await db.Equipment.AsNoTracking().Where(e => qcIds.Values.Contains(e.Id)).ToDictionaryAsync(e => e.Code, e => e.CommissionedOn);
            Assert.Equal((new DateOnly(2013, 2, 1), new DateOnly(2014, 3, 3)), (dates["QC05"], dates["QC06"]));
            Assert.Equal(1, await db.AuditEntries.CountAsync(a => a.Action == PartWorkbookImporter.CommissionAction && a.EquipmentId == qcIds["QC05"]));

            // R2: the skipped cranes keep their bindings; QC11 has the left rail on the left mesh again.
            var afterEntries = await db.SceneBindingEntries.AsNoTracking().OrderBy(e => e.Id).Select(e => new { e.Id, e.NodeKey, e.PartPositionId, e.SubInstanceId }).ToListAsync();
            Assert.Equal(setupEntries.Where(e => e.Id != qc11.Entries[HingeMesh].Id && e.Id != qc11.Entries[LeftMesh].Id),
                afterEntries.Where(e => e.Id != qc11.Entries[HingeMesh].Id && e.Id != qc11.Entries[LeftMesh].Id));
            Assert.Equal(qc11.Left, afterEntries.Single(e => e.Id == qc11.Entries[LeftMesh].Id).PartPositionId);
            Assert.Equal(PositionStates.Active, (await db.PartPositions.AsNoTracking().SingleAsync(p => p.Id == added)).State);

            // Idempotent: a repeat import is unchanged and refreshes nothing; the held part waits.
            var repeat = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("unchanged", repeat.Outcome);
            Assert.All(repeat.Equipment, e => Assert.Equal((0, 0, null), (e.Refreshed, e.Remapped, e.CommissionedOn)));
            Assert.Equal(heldBefore + 1, repeat.Equipment.Single(e => e.Code == "QC03").Held);
            Assert.Equal("unchanged", (await new RtgPartImporter(db, Clock).ImportAsync(default)).Outcome);

            // Once the request is decided, the next import refreshes the part.
            await db.ApprovalRequests.Where(a => a.Id == approval.Id).ExecuteUpdateAsync(u => u.SetProperty(a => a.State, ApprovalRequest.Withdrawn)
                .SetProperty(a => a.DecidedById, admin.Binding).SetProperty(a => a.DecidedUtc, DateTime.UtcNow));
            var released = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal((1, heldBefore), (released.Equipment.Single(e => e.Code == "QC03").Refreshed, released.Equipment.Single(e => e.Code == "QC03").Held));
            Assert.Equal(heldPart.Life, (await db.PartPositions.AsNoTracking().SingleAsync(p => p.Id == heldPart.Id)).ComponentLifeMonths);
            Assert.Equal("unchanged", (await new QcPartImporter(db, Clock).ImportAsync(default)).Outcome);
        }
        finally { storage.Delete(recursive: true); }
    }
}
