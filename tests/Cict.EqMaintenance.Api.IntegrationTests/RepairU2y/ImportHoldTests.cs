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

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2y;

/// <summary>
/// Repair-U2y step 3 (D-521..D-525): a QC / RTG import never makes a pending approval request stale. A part with a pending request is not
/// refreshed, restored, relinked (also when matched without its row link, N1) or retired, its missing workbook events wait (L3), and the
/// asset's commissioning step waits while pending requests target parts predicted from Commissioned on (L2). The report gives the
/// commissioning date before and after, "unchanged" when it already matches (L1), RTG Commissioned on by the RTG rule (D-523), and the
/// parts that newly appear on the right card by default (N2). The first import after the requests are decided applies what waited.
/// </summary>
public sealed class ImportHoldTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string A = Work.A;

    [Theory]
    [InlineData("RTG01", "2013-02-01")]
    [InlineData("RTG40", "2013-02-01")]
    [InlineData("RTG41", "2019-02-01")]
    [InlineData("RTG46", "2019-02-01")]
    [InlineData("RTG47", null)]
    [InlineData("RTG00", null)]
    [InlineData("QC01", null)]
    public void Rtg_commissioning_dates_follow_D487(string code, string? expected)
    {
        Assert.Equal(expected, BusinessDate.Text(PartWorkbookImporter.RtgCommissionedOn(code)));
        Assert.Equal(expected, BusinessDate.Text(PartWorkbookImporter.CommissionedOnRule("RTG", code)));
    }

    private static string Json(object value) => JsonSerializer.Serialize(value, JsonOptions);

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Pending_requests_hold_the_import_and_the_report_shows_commissioning_before_after_and_the_right_card_impact()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2y3-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2y3-test", default);

            // D-523: a fresh seed carries the RTG commissioning dates and one marker per RTG (and per QC, D-507).
            var ids = new Dictionary<string, Guid>();
            foreach (var code in Enumerable.Range(1, 14).Select(n => $"QC{n:00}").Concat(Enumerable.Range(1, 46).Select(n => $"RTG{n:00}")))
                ids[code] = await database.EquipmentIdAsync(code);
            var rtgCodes = ids.Keys.Where(c => c.StartsWith("RTG", StringComparison.Ordinal)).ToArray();
            var dates = await db.Equipment.AsNoTracking().Where(e => ids.Values.Contains(e.Id)).ToDictionaryAsync(e => e.Code, e => e.CommissionedOn);
            Assert.All(rtgCodes, code => Assert.Equal(PartWorkbookImporter.RtgCommissionedOn(code), dates[code]));
            var markers = await db.AuditEntries.AsNoTracking().Where(a => a.Action == PartWorkbookImporter.CommissionAction).Select(a => a.EquipmentId!.Value).ToListAsync();
            Assert.Equal(ids.Values.Order(), markers.Order());
            var freshQc = (QcPartImportReport)await new QcPartImporter(db, Clock).PreviewAsync(default);
            var freshRtg = (QcPartImportReport)await new RtgPartImporter(db, Clock).PreviewAsync(default);
            Assert.All(freshQc.Equipment.Concat(freshRtg.Equipment), e => Assert.Equal((null, null, null, 0, 0),
                (e.Commissioning, e.CommissionedOn, e.CommissionedOnBefore, e.NewlyShown, e.HeldHistoryEvents)));
            var baseHeld = freshQc.Equipment.ToDictionary(e => e.Code, e => e.Held);

            var work = await Work.StartAsync(database, role: EqRoles.Admin);
            await using var host = work.Factory;
            var api = work.Api;
            var member = await database.AddUserAsync(EqRoles.EqTeam);
            var adminActor = new ActorContext(api.User.Binding, api.User.Subject, "u2y3-test");
            var register = new SparePartRegister(db, Clock, new InstallationEngine(db));

            async Task<JsonElement> RowAsync(Guid equipment, Guid part) =>
                (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={equipment}&positionId={part}"))).GetProperty("rows")[0];
            string PartPath(Guid equipment, Guid part) => $"{A}/equipment/{equipment}/positions/{part}/spare-part";
            async Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> RequestAsync(Guid equipment, Guid part, string action, Func<string, object> body)
            {
                var response = await api.Post($"{PartPath(equipment, part)}/{action}", body(Work.Version(await RowAsync(equipment, part))), asUser: member);
                Assert.True(response.Status == HttpStatusCode.Accepted, $"{action}: {(int)response.Status} {response.Body}");
                return response;
            }
            var pendingTargets = (await db.ApprovalRequests.AsNoTracking().Where(a => a.State == ApprovalRequest.Pending && a.TargetKey.StartsWith("position:"))
                .Select(a => a.TargetKey).ToListAsync()).Select(k => Guid.Parse(k["position:".Length..])).ToHashSet();
            async Task<List<PartPosition>> FreeOriginalsAsync(string code)
            {
                var id = ids[code];
                var recorded = await db.SparePartConditionHistory.AsNoTracking().Where(h => h.EquipmentId == id && h.Source != "qcWorkbook" && h.Source != "rtgWorkbook")
                    .Select(h => h.PartPositionId).Distinct().ToListAsync();
                var originals = await db.SparePartConditions.AsNoTracking().Where(c => c.EquipmentId == id && c.Condition == "original" && c.CurrentInstallationId == null)
                    .Select(c => c.PartPositionId).ToListAsync();
                return await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id && p.ComponentWorkbookRow != null && p.State == PositionStates.Active
                        && p.IsMajorSparePart && p.PositionKind == PositionKinds.Serialized && p.ComponentWorkbookFittedOn != null && p.ComponentWorkbookReplacedOn == null
                        && originals.Contains(p.Id) && !recorded.Contains(p.Id) && !pendingTargets.Contains(p.Id))
                    .OrderBy(p => p.ComponentWorkbookRow).ToListAsync();
            }
            async Task SetCommissioningAsync(string code, DateOnly date)
            {
                await db.AuditEntries.Where(a => a.Action == PartWorkbookImporter.CommissionAction && a.EquipmentId == ids[code]).ExecuteDeleteAsync();
                await db.Equipment.Where(e => e.Id == ids[code]).ExecuteUpdateAsync(u => u.SetProperty(e => e.CommissionedOn, date));
            }

            // ---- L1: before -> after (QC05, RTG05), unchanged (QC04) ----
            await SetCommissioningAsync("QC05", new DateOnly(2010, 5, 5));
            await SetCommissioningAsync("QC04", new DateOnly(2013, 2, 1));
            await SetCommissioningAsync("RTG05", new DateOnly(2012, 12, 12));

            // ---- L2: QC07 commissioning waits for a pending changeNextReplacement and a pending amend on parts predicted from it ----
            await SetCommissioningAsync("QC07", new DateOnly(2011, 1, 1));
            var qc07Sub = (await FreeOriginalsAsync("QC07"))[0].ComponentSubAssemblyId!.Value;
            async Task<Guid> AddOriginalAsync(string name)
            {
                var added = await register.AddAsync(adminActor, ids["QC07"], new AddSparePart(null, null, null, "original", null, "U2y3 item", "U2y3 brand", null, null, null,
                    qc07Sub, name, 1, null, 24), default);
                db.ChangeTracker.Clear();
                return JsonSerializer.SerializeToElement(added.Body, JsonOptions).GetProperty("position").GetProperty("id").GetGuid();
            }
            var p1 = await AddOriginalAsync("U2y3 part predicted from commissioning A");
            var p2 = await AddOriginalAsync("U2y3 part predicted from commissioning B");
            var p1Row = await RowAsync(ids["QC07"], p1);
            Assert.Equal(("life", "2013-01-01"), (p1Row.GetProperty("predictionSource").GetString(), p1Row.GetProperty("nextPredictedReplacement").GetString()));
            var schedule = await RequestAsync(ids["QC07"], p1, "change-next-replacement", v => new { version = v, nextReplacementOn = "2040-01-01", reason = "U2y3 extension" });
            var amendCommissioned = await RequestAsync(ids["QC07"], p2, "amend", v => new { version = v, brand = "U2y3 amended brand", reason = "U2y3 amend" });

            // ---- L2 / L3: QC08 restores wait (renamed workbook parts with pending requests); one part also misses its workbook events ----
            var qc08 = await FreeOriginalsAsync("QC08");
            var (p3, p4) = (qc08[0], qc08[1]);
            await db.PartPositions.Where(p => p.Id == p3.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.DisplayName, "U2y3 renamed A"));
            await db.PartPositions.Where(p => p.Id == p4.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.DisplayName, "U2y3 renamed B"));
            var p3Events = await db.SparePartConditionHistory.CountAsync(h => h.PartPositionId == p3.Id && h.Source == "qcWorkbook");
            Assert.True(p3Events > 0);
            await db.SparePartConditionHistory.Where(h => h.PartPositionId == p3.Id && h.Source == "qcWorkbook").ExecuteDeleteAsync();
            await SetCommissioningAsync("QC08", new DateOnly(2012, 2, 2));
            var restoreSchedule = await RequestAsync(ids["QC08"], p3.Id, "change-next-replacement", v => new { version = v, nextReplacementOn = "2045-01-01", reason = "U2y3 extension" });
            var restoreAmend = await RequestAsync(ids["QC08"], p4.Id, "amend", v => new { version = v, brand = "U2y3 amended brand", reason = "U2y3 amend" });

            // ---- N1: QC09 a part matched without its row link (stale row number) with a pending request ----
            var p5 = (await FreeOriginalsAsync("QC09"))[0];
            await db.PartPositions.Where(p => p.Id == p5.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentWorkbookRow, 99999));
            var relinkSchedule = await RequestAsync(ids["QC09"], p5.Id, "change-next-replacement", v => new { version = v, nextReplacementOn = "2046-01-01", reason = "U2y3 extension" });

            // ---- N2: QC10 two workbook parts back to Not recorded, one of them unticked while Not recorded ----
            var qc10 = await FreeOriginalsAsync("QC10");
            var (p6, p7) = (qc10[0], qc10[1]);
            await db.SparePartConditions.Where(c => c.PartPositionId == p6.Id || c.PartPositionId == p7.Id).ExecuteUpdateAsync(u => u.SetProperty(c => c.Condition, (string?)null));
            db.SparePartVisibility.Add(new SparePartVisibility { PartPositionId = p7.Id, EquipmentId = ids["QC10"], Shown = false, HiddenWhileNotRecorded = true,
                ChangedUtc = DateTime.UtcNow, ChangedByProfileId = api.User.Binding });
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();
            Assert.False((await RowAsync(ids["QC10"], p6.Id)).GetProperty("shownInRightCard").GetBoolean());
            Assert.False((await RowAsync(ids["QC10"], p7.Id)).GetProperty("shownInRightCard").GetBoolean());

            // ---- Preview: read-only ----
            var (audits, history) = (await db.AuditEntries.CountAsync(), await db.SparePartConditionHistory.CountAsync());
            var preview = (QcPartImportReport)await new QcPartImporter(db, Clock).PreviewAsync(default);
            var previewRtg = (QcPartImportReport)await new RtgPartImporter(db, Clock).PreviewAsync(default);
            Assert.Equal((audits, history), (await db.AuditEntries.CountAsync(), await db.SparePartConditionHistory.CountAsync()));
            var crane = preview.Equipment.ToDictionary(e => e.Code);
            Assert.Equal(("unchanged", "2013-02-01", "2013-02-01"), (crane["QC04"].Commissioning, crane["QC04"].CommissionedOnBefore, crane["QC04"].CommissionedOn));
            Assert.Equal(("set", "2010-05-05", "2013-02-01"), (crane["QC05"].Commissioning, crane["QC05"].CommissionedOnBefore, crane["QC05"].CommissionedOn));
            Assert.Equal(("held", "2011-01-01", "2013-02-01"), (crane["QC07"].Commissioning, crane["QC07"].CommissionedOnBefore, crane["QC07"].CommissionedOn));
            Assert.Equal(["Commissioned on waits: 2 pending requests on parts predicted from it (U2y3 part predicted from commissioning A, U2y3 part predicted from commissioning B)"],
                crane["QC07"].HeldNotes!);
            Assert.Equal(("set", "2012-02-02"), (crane["QC08"].Commissioning, crane["QC08"].CommissionedOnBefore));
            Assert.Equal((baseHeld["QC08"] + 2, 0, p3Events), (crane["QC08"].Held, crane["QC08"].Restored, crane["QC08"].HeldHistoryEvents));
            Assert.Equal(["Restore waits: U2y3 renamed A (pending approval)", "Restore waits: U2y3 renamed B (pending approval)"], crane["QC08"].HeldNotes!);
            Assert.Equal(baseHeld["QC09"] + 1, crane["QC09"].Held);
            Assert.Equal([$"Relink waits: {p5.DisplayName} (pending approval)"], crane["QC09"].HeldNotes!);
            Assert.Equal((2, 1, 2), (crane["QC10"].NewlyShown, crane["QC10"].UnticksEnded, crane["QC10"].Refreshed));
            Assert.Equal((0, p3Events), (preview.NewHistoryEvents, preview.HeldHistoryEvents));
            Assert.All(preview.Equipment.Where(e => e.Code is not ("QC04" or "QC05" or "QC07" or "QC08")), e => Assert.Null(e.Commissioning));
            var rtgCrane = previewRtg.Equipment.ToDictionary(e => e.Code);
            Assert.Equal(("set", "2012-12-12", "2013-02-01"), (rtgCrane["RTG05"].Commissioning, rtgCrane["RTG05"].CommissionedOnBefore, rtgCrane["RTG05"].CommissionedOn));
            Assert.All(previewRtg.Equipment.Where(e => e.Code != "RTG05"), e => Assert.Null(e.Commissioning));

            // ---- Import: equal to the preview; nothing a pending request depends on changes ----
            var imported = await new QcPartImporter(db, Clock).ImportAsync(default);
            var importedRtg = await new RtgPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal(("imported", "imported"), (imported.Outcome, importedRtg.Outcome));
            Assert.Equal(Json(preview.Equipment), Json(imported.Equipment));
            Assert.Equal(Json(previewRtg.Equipment), Json(importedRtg.Equipment));
            Assert.Equal((preview.NewHistoryEvents, preview.HeldHistoryEvents), (imported.NewHistoryEvents, imported.HeldHistoryEvents));
            db.ChangeTracker.Clear();
            dates = await db.Equipment.AsNoTracking().Where(e => ids.Values.Contains(e.Id)).ToDictionaryAsync(e => e.Code, e => e.CommissionedOn);
            Assert.Equal(new DateOnly(2011, 1, 1), dates["QC07"]);
            Assert.Equal((new DateOnly(2013, 2, 1), new DateOnly(2013, 2, 1), new DateOnly(2013, 2, 1), new DateOnly(2013, 2, 1)),
                (dates["QC04"], dates["QC05"], dates["QC08"], dates["RTG05"]));
            Assert.False(await db.AuditEntries.AnyAsync(a => a.Action == PartWorkbookImporter.CommissionAction && a.EquipmentId == ids["QC07"]));
            Assert.Equal(1, await db.AuditEntries.CountAsync(a => a.Action == PartWorkbookImporter.CommissionAction && a.EquipmentId == ids["QC04"]));
            var parts = await db.PartPositions.AsNoTracking().Where(p => p.Id == p3.Id || p.Id == p4.Id || p.Id == p5.Id).ToDictionaryAsync(p => p.Id);
            Assert.Equal(("U2y3 renamed A", "U2y3 renamed B", 99999), (parts[p3.Id].DisplayName, parts[p4.Id].DisplayName, parts[p5.Id].ComponentWorkbookRow));
            Assert.Equal(0, await db.SparePartConditionHistory.CountAsync(h => h.PartPositionId == p3.Id && h.Source == "qcWorkbook"));
            Assert.True((await RowAsync(ids["QC10"], p6.Id)).GetProperty("shownInRightCard").GetBoolean());
            Assert.True((await RowAsync(ids["QC10"], p7.Id)).GetProperty("shownInRightCard").GetBoolean());

            // ---- Decide: no request is stale ----
            foreach (var request in new[] { schedule, amendCommissioned, restoreSchedule, restoreAmend, relinkSchedule }) await api.ApproveAsync(request);
            Assert.Equal("2040-01-01", (await RowAsync(ids["QC07"], p1)).GetProperty("nextPredictedReplacement").GetString());
            Assert.Equal("U2y3 amended brand", (await RowAsync(ids["QC07"], p2)).GetProperty("brand").GetString());
            Assert.Equal("2045-01-01", (await RowAsync(ids["QC08"], p3.Id)).GetProperty("nextPredictedReplacement").GetString());
            Assert.Equal("U2y3 amended brand", (await RowAsync(ids["QC08"], p4.Id)).GetProperty("brand").GetString());
            Assert.Equal("2046-01-01", (await RowAsync(ids["QC09"], p5.Id)).GetProperty("nextPredictedReplacement").GetString());

            // ---- The first import after the decisions applies what waited ----
            db.ChangeTracker.Clear();
            var released = await new QcPartImporter(db, Clock).ImportAsync(default);
            var after = released.Equipment.ToDictionary(e => e.Code);
            Assert.Equal(("set", "2011-01-01", "2013-02-01"), (after["QC07"].Commissioning, after["QC07"].CommissionedOnBefore, after["QC07"].CommissionedOn));
            Assert.Equal((2, baseHeld["QC08"], 0), (after["QC08"].Restored, after["QC08"].Held, after["QC08"].HeldHistoryEvents));
            Assert.Equal((baseHeld["QC09"], null), (after["QC09"].Held, after["QC09"].HeldNotes));
            Assert.Equal((p3Events, 0), (released.NewHistoryEvents, released.HeldHistoryEvents));
            db.ChangeTracker.Clear();
            parts = await db.PartPositions.AsNoTracking().Where(p => p.Id == p3.Id || p.Id == p4.Id || p.Id == p5.Id).ToDictionaryAsync(p => p.Id);
            Assert.Equal((p3.DisplayName, p4.DisplayName, p5.ComponentWorkbookRow), (parts[p3.Id].DisplayName, parts[p4.Id].DisplayName, parts[p5.Id].ComponentWorkbookRow));
            Assert.Equal(p3Events, await db.SparePartConditionHistory.CountAsync(h => h.PartPositionId == p3.Id && h.Source == "qcWorkbook"));
            Assert.Equal(new DateOnly(2013, 2, 1), (await db.Equipment.AsNoTracking().SingleAsync(e => e.Id == ids["QC07"])).CommissionedOn);
            // App values stay: the approved manual dates and the amended brand; the amended part is now predicted from the new date.
            Assert.Equal("2045-01-01", (await RowAsync(ids["QC08"], p3.Id)).GetProperty("nextPredictedReplacement").GetString());
            Assert.Equal("2046-01-01", (await RowAsync(ids["QC09"], p5.Id)).GetProperty("nextPredictedReplacement").GetString());
            Assert.Equal("2015-02-01", (await RowAsync(ids["QC07"], p2)).GetProperty("nextPredictedReplacement").GetString());

            // ---- Repeat: unchanged ----
            var repeat = await new QcPartImporter(db, Clock).ImportAsync(default);
            var repeatRtg = await new RtgPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal(("unchanged", "unchanged"), (repeat.Outcome, repeatRtg.Outcome));
            Assert.All(repeat.Equipment.Concat(repeatRtg.Equipment), e => Assert.Equal((0, 0, 0, null, 0), (e.Refreshed, e.Restored, e.Remapped, e.Commissioning, e.NewlyShown)));
            Assert.Equal((0, 0), (repeat.NewHistoryEvents, repeat.HeldHistoryEvents));
            Assert.All(repeat.Equipment, e => Assert.Equal(baseHeld[e.Code], e.Held));
        }
        finally { storage.Delete(recursive: true); }
    }
}
