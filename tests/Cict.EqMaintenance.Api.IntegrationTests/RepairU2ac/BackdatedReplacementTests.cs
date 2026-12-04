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
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ac;

/// <summary>
/// Repair-U2ac (U2-C63, D-528..D-531), the user's revision of D-515 ("user can add older dates with approval.. admin can adjust.."):
/// a register replacement dated before the latest recorded date of a part without app installation events is an approval request
/// for EQ users (reason required, live row unchanged until approved, one pending per part, stale check, no self-approval) and is
/// recorded directly, self-authorised, by an Admin / HOD / EQ Section Head with a reason. On approval it is applied as if recorded on
/// that date. Dates on or after the floor stay immediate; dates before an app installation event stay refused for everyone. Job
/// completion lines below the floor: Admin allowed with a reason (Repair-U2ac2, D-534), others 409 pointing to the register request;
/// Admin corrections allowed.
/// </summary>
public sealed class BackdatedReplacementTests(P07Database db) : IClassFixture<P07Database>
{
    private static int workbookRow = 91000;
    private static readonly string[] StateFields = ["condition", "replacedOn", "fittedOn", "brand", "itemDescription", "currentInstallationId", "nextPredictedReplacement", "version"];

    private static string PathFor(Guid equipment, Guid part) => $"{A}/equipment/{equipment}/positions/{part}/spare-part";
    private static string State(JsonElement row) => string.Join("|", StateFields.Select(f => row.GetProperty(f).ToString()));
    private static async Task<JsonElement> Current(HttpApi api, Guid equipment, Guid part) =>
        (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={equipment}&positionId={part}"))).GetProperty("rows")[0];

    private static object Replacement(JsonElement row, string date, string? reason = null, string brand = "Backdated brand") => new
    {
        version = Version(row), expectedCurrentInstallationId = (Guid?)null, replacedOn = date, itemDescription = "Back-dated bearing (synthetic)", brand,
        quantity = 1, uom = "ea", reason,
    };

    /// <summary>A synthetic workbook part (Replaced on the workbook's last replacement, 100 days ago) without app installation events.</summary>
    private async Task<Guid> WorkbookPartAsync(Guid equipment)
    {
        var part = await db.Next("QC01");
        var replaced = DateOnly.Parse(DaysAgo(100));
        await db.ExecAsync("UPDATE eq.PartPosition SET IsMajorSparePart = 1, SparePartTypeId = {3}, ComponentWorkbookRow = {4}, ComponentWorkbookReplacedOn = {1}, ComponentWorkbookFittedOn = {1}, ComponentWorkbookDueOn = {2}, ComponentLifeMonths = 12 WHERE Id = {0}",
            part.Id, replaced, replaced.AddMonths(12), db.SpareTypeId, Interlocked.Increment(ref workbookRow));
        await using var context = db.NewContext();
        context.SparePartConditions.Add(new SparePartCondition { PartPositionId = part.Id, EquipmentId = equipment, Condition = "replaced", ReplacedOn = replaced,
            Brand = "Workbook brand", LastSource = "qcWorkbook", Revision = 1, UpdatedUtc = DateTime.UtcNow });
        await context.SaveChangesAsync();
        return part.Id;
    }

    [Fact]
    public async Task Backdated_register_replacement_is_requested_approved_rejected_or_recorded_directly_by_an_approver()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var colleague = await db.AddUserAsync(EqRoles.EqTeam);
        var head = await db.AddUserAsync(EqRoles.EqTeam);
        await db.SetFixtureSectionHeadAsync(head, "EQ");
        var equipment = await db.EquipmentIdAsync("QC01");
        await using var context = db.NewContext();

        // ---- EQ user: reason required (with the latest recorded date), then a pending request; the live row is unchanged ----
        var a = await WorkbookPartAsync(equipment);
        var rowA = await Current(api, equipment, a);
        Assert.Equal(DaysAgo(100), rowA.GetProperty("replacedOn").GetString());
        var noReason = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(rowA, DaysAgo(130)), asUser: member);
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required", DaysAgo(100)),
            (noReason.Status, HttpApi.Code(noReason.Body), noReason.Body.GetProperty("latestRecordedOn").GetString()));
        var requested = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(rowA, DaysAgo(130), "Found the 2026 work order"), asUser: member);
        Assert.True(requested.Status == HttpStatusCode.Accepted, requested.Body.ToString());
        Assert.Equal(("pending", $"position:{a}"), (requested.Body.GetProperty("state").GetString(), requested.Body.GetProperty("targetKey").GetString()));
        Assert.Equal(State(rowA), State(await Current(api, equipment, a)));
        Assert.Equal(0, await context.InstallationEvents.CountAsync(e => e.PartPositionId == a));
        var pendingTargets = await api.Ok(api.Get($"{A}/approvals/pending-targets", member));
        Assert.Contains(pendingTargets.GetProperty("items").EnumerateArray(), item => item.GetProperty("targetKey").GetString() == $"position:{a}");
        // The approver's inbox shows the request with the latest recorded date and the requested date and item.
        var inbox = await api.Ok(api.Get($"{A}/approvals"));
        var card = inbox.GetProperty("pending").EnumerateArray().Single(item => item.GetProperty("targetKey").GetString() == $"position:{a}");
        Assert.Equal("sparepart.recordReplacement", card.GetProperty("operation").GetString());
        Assert.StartsWith("Back-dated replacement: QC01", card.GetProperty("label").GetString());
        Assert.Equal((DaysAgo(100), DaysAgo(130), "Back-dated bearing (synthetic)"), (card.GetProperty("oldValue").GetProperty("replacedOn").GetString(),
            card.GetProperty("requestedValue").GetProperty("replacedOn").GetString(), card.GetProperty("requestedValue").GetProperty("itemDescription").GetString()));

        // One pending request per part; nobody decides their own request.
        var second = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(rowA, DaysAgo(120), "Another date"), asUser: colleague);
        Assert.Equal((HttpStatusCode.Conflict, "approval_already_pending"), (second.Status, HttpApi.Code(second.Body)));
        var approvalId = requested.Body.GetProperty("approvalId").GetGuid();
        var own = await api.Post($"{A}/approvals/{approvalId}/approve", new { }, asUser: member);
        Assert.Equal((HttpStatusCode.Forbidden, "approval_own_request"), (own.Status, HttpApi.Code(own.Body)));

        // Approve: applied as if recorded on that date (event, history with the reason by the requester, schedule from the date).
        await api.ApproveAsync(requested);
        var approved = await Current(api, equipment, a);
        Assert.Equal(("replaced", DaysAgo(130), "Backdated brand", "life"), (approved.GetProperty("condition").GetString(), approved.GetProperty("replacedOn").GetString(),
            approved.GetProperty("brand").GetString(), approved.GetProperty("predictionSource").GetString()));
        Assert.Equal(BusinessDate.Text(DateOnly.Parse(DaysAgo(130)).AddMonths(12)), approved.GetProperty("nextPredictedReplacement").GetString());
        Assert.Equal(JsonValueKind.String, approved.GetProperty("currentInstallationId").ValueKind);
        var ev = await context.InstallationEvents.AsNoTracking().SingleAsync(e => e.PartPositionId == a && e.VoidedUtc == null);
        Assert.Equal((EventKinds.ConditionReplacement, DateOnly.Parse(DaysAgo(130)), member.Binding), (ev.Kind, ev.BusinessDate, ev.RecordedByProfileId));
        var history = await context.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == a).OrderByDescending(h => h.Revision).FirstAsync();
        Assert.Equal(("registerReplacement", "Found the 2026 work order", member.Binding), (history.Source, history.Reason, history.ActorProfileId));
        var backdatedAudit = await context.AuditEntries.AsNoTracking().SingleAsync(x => x.Action == "installation.backdated" && x.EntityId == a.ToString());
        Assert.Equal("Found the 2026 work order", backdatedAudit.Reason);
        Assert.Equal(ApprovalRequest.Approved, (await context.ApprovalRequests.AsNoTracking().SingleAsync(r => r.Id == approvalId)).State);

        // After the replacement the part has an app installation: an earlier date is now refused for everyone (event order), no approval offered.
        var belowEvent = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(approved, DaysAgo(140), "Even earlier"), asUser: member);
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation", false), (belowEvent.Status, HttpApi.Code(belowEvent.Body), belowEvent.Body.GetProperty("approvalAvailable").GetBoolean()));
        var adminBelowEvent = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(approved, DaysAgo(140), "Even earlier"));
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation"), (adminBelowEvent.Status, HttpApi.Code(adminBelowEvent.Body)));

        // ---- Reject: unchanged; a new request is possible afterwards ----
        var b = await WorkbookPartAsync(equipment);
        var rowB = await Current(api, equipment, b);
        var rejectMe = await api.Post(PathFor(equipment, b) + "/record-replacement", Replacement(rowB, DaysAgo(150), "Old note"), asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, rejectMe.Status);
        var rejected = await api.Ok(api.Post($"{A}/approvals/{rejectMe.Body.GetProperty("approvalId").GetGuid()}/reject", new { reason = "No evidence" }));
        Assert.Equal("rejected", rejected.GetProperty("state").GetString());
        Assert.Equal(State(rowB), State(await Current(api, equipment, b)));
        Assert.Equal(0, await context.InstallationEvents.CountAsync(e => e.PartPositionId == b));
        var again = await api.Post(PathFor(equipment, b) + "/record-replacement", Replacement(rowB, DaysAgo(150), "Evidence attached"), asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, again.Status);
        await api.Ok(api.Post($"{A}/approvals/{again.Body.GetProperty("approvalId").GetGuid()}/withdraw", new { }, asUser: member));

        // ---- Stale: another change to the row after the request; approval refuses and applies nothing ----
        var c = await WorkbookPartAsync(equipment);
        var rowC = await Current(api, equipment, c);
        var staleRequest = await api.Post(PathFor(equipment, c) + "/record-replacement", Replacement(rowC, DaysAgo(110), "Stale check"), asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, staleRequest.Status);
        var remarked = await api.Ok(api.Post(PathFor(equipment, c) + "/remarks", new { version = Version(rowC), remarks = "Changed meanwhile" }, asUser: colleague));
        var stale = await api.Post($"{A}/approvals/{staleRequest.Body.GetProperty("approvalId").GetGuid()}/approve", new { });
        Assert.Equal((HttpStatusCode.Conflict, "approval_stale"), (stale.Status, HttpApi.Code(stale.Body)));
        Assert.Equal(State(remarked), State(await Current(api, equipment, c)));
        Assert.Equal(0, await context.InstallationEvents.CountAsync(e => e.PartPositionId == c));

        // ---- Admin: reason required, then recorded directly and self-authorised; an EQ Section Head likewise (D-387) ----
        var d = await WorkbookPartAsync(equipment);
        var rowD = await Current(api, equipment, d);
        var adminNoReason = await api.Post(PathFor(equipment, d) + "/record-replacement", Replacement(rowD, DaysAgo(125)));
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required"), (adminNoReason.Status, HttpApi.Code(adminNoReason.Body)));
        Assert.Equal(State(rowD), State(await Current(api, equipment, d)));
        var direct = await api.Ok(api.Post(PathFor(equipment, d) + "/record-replacement", Replacement(rowD, DaysAgo(125), "Admin: replacement record found")));
        Assert.Equal(DaysAgo(125), direct.GetProperty("replacedOn").GetString());
        var self = await context.ApprovalRequests.AsNoTracking().SingleAsync(r => r.TargetKey == $"position:{d}");
        Assert.Equal((ApprovalRequest.SelfAuthorised, "sparepart.recordReplacement", api.User.Binding), (self.State, self.Operation, self.DecidedById));
        Assert.True(await context.AuditEntries.AnyAsync(x => x.Action == "approval.selfAuthorised" && x.EntityId == self.Id.ToString()));
        Assert.Equal("Admin: replacement record found", (await context.SparePartConditionHistory.AsNoTracking().Where(h => h.PartPositionId == d)
            .OrderByDescending(h => h.Revision).FirstAsync()).Reason);
        var e = await WorkbookPartAsync(equipment);
        var headDirect = await api.Ok(api.Post(PathFor(equipment, e) + "/record-replacement", Replacement(await Current(api, equipment, e), DaysAgo(105), "Section Head record"), asUser: head));
        Assert.Equal(DaysAgo(105), headDirect.GetProperty("replacedOn").GetString());
        Assert.Equal(ApprovalRequest.SelfAuthorised, (await context.ApprovalRequests.AsNoTracking().SingleAsync(r => r.TargetKey == $"position:{e}")).State);

        // ---- Same date and later dates stay immediate for everyone (no approval row) ----
        var f = await WorkbookPartAsync(equipment);
        var same = await api.Ok(api.Post(PathFor(equipment, f) + "/record-replacement", Replacement(await Current(api, equipment, f), DaysAgo(100)), asUser: member));
        Assert.Equal(DaysAgo(100), same.GetProperty("replacedOn").GetString());
        var g = await WorkbookPartAsync(equipment);
        var later = await api.Ok(api.Post(PathFor(equipment, g) + "/record-replacement", Replacement(await Current(api, equipment, g), DaysAgo(50)), asUser: member));
        Assert.Equal(DaysAgo(50), later.GetProperty("replacedOn").GetString());
        Assert.False(await context.ApprovalRequests.AnyAsync(r => r.TargetKey == $"position:{f}" || r.TargetKey == $"position:{g}"));
    }

    [Fact]
    public async Task Backdated_job_lines_are_refused_for_a_non_admin_completion_and_allowed_for_admin_completion_and_correction()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db);
        using var host = work.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var equipment = await db.EquipmentIdAsync("QC01");
        await using var context = db.NewContext();

        var h = await WorkbookPartAsync(equipment);
        var job = await work.CreateJobAsync(equipment, title: "U2ac back-dated line (synthetic)");
        var refused = await work.CompleteAsync(job, Today, [Line(h, DaysAgo(130))]);
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation", DaysAgo(100), true), (refused.Status, HttpApi.Code(refused.Body),
            refused.Body.GetProperty("latestRecordedOn").GetString(), refused.Body.GetProperty("approvalAvailable").GetBoolean()));
        Assert.Contains("Record replacement", refused.Body.GetProperty("title").GetString());
        Assert.Equal(0, await context.InstallationEvents.CountAsync(x => x.PartPositionId == h));
        // Repair-U2ac2 A4 (D-534): the Admin completion needs a reason (kept in the installation.backdated audit).
        var noReason = await work.CompleteAsync(job, Today, [Line(h, DaysAgo(130))], asUser: admin);
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required"), (noReason.Status, HttpApi.Code(noReason.Body)));
        var completed = await work.Api.Post($"{A}/jobs/{Id(job)}/complete", new { version = Version(job), completedOn = Today, completionNote = "Work completed (synthetic test)",
            lines = new[] { Line(h, DaysAgo(130)) }, reason = "U2ac: Admin completion with a job card" }, asUser: admin);
        Assert.True(completed.Status == HttpStatusCode.OK, completed.Body.ToString());
        var row = await Current(work.Api, equipment, h);
        Assert.Equal(("replaced", DaysAgo(130)), (row.GetProperty("condition").GetString(), row.GetProperty("replacedOn").GetString()));
        Assert.True(await context.AuditEntries.AnyAsync(x => x.Action == "installation.backdated" && x.EntityId == h.ToString()));

        // Admin correction addLines below the floor of another workbook part (the correction's reason is the audit reason).
        var i = await WorkbookPartAsync(equipment);
        var other = await db.Next("QC01");
        var second = await work.CreateJobAsync(equipment, title: "U2ac correction with a back-dated added line (synthetic)");
        var secondDone = await work.CompletedAsync(second, Today, Line(other.Id, Today));
        var corrected = await work.Api.Post($"{A}/jobs/{Id(secondDone)}/corrections", new
        {
            version = Version(secondDone), reason = "U2ac: line found in the 2026 work order", addLines = new[] { Line(i, DaysAgo(140)) },
        }, asUser: admin);
        Assert.True(corrected.Status == HttpStatusCode.OK, corrected.Body.ToString());
        Assert.Equal(DaysAgo(140), (await Current(work.Api, equipment, i)).GetProperty("replacedOn").GetString());
        Assert.Equal("U2ac: line found in the 2026 work order", (await context.AuditEntries.AsNoTracking()
            .SingleAsync(x => x.Action == "installation.backdated" && x.EntityId == i.ToString())).Reason);
    }

    /// <summary>
    /// On a real QC workbook part (seeded 03_12 list): a pending back-dated request holds the part in the QC import (D-521: the rename is
    /// not restored, nothing goes stale), the approval applies it, an Admin void returns the workbook state (D-514 / D-520), and the next
    /// import restores the name; a repeat is unchanged.
    /// </summary>
    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task A_pending_backdated_request_holds_the_import_and_a_void_after_approval_restores_the_workbook_state()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var context = database.NewContext();
        context.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ac-test-");
        try
        {
            var clock = new SystemClock();
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(context, clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ac-test", default);
            var work = await Work.StartAsync(database, role: EqRoles.Admin);
            using var host = work.Factory;
            var api = work.Api;
            var member = await database.AddUserAsync(EqRoles.EqTeam);
            var qc05 = await database.EquipmentIdAsync("QC05");
            var baseHeld = ((QcPartImportReport)await new QcPartImporter(context, clock).PreviewAsync(default)).Equipment.Single(x => x.Code == "QC05").Held;

            var pending = (await context.ApprovalRequests.AsNoTracking().Where(x => x.State == ApprovalRequest.Pending).Select(x => x.TargetKey).ToListAsync()).ToHashSet();
            var touched = (await context.SparePartConditionHistory.AsNoTracking().Where(x => x.Source != "qcWorkbook" && x.Source != "rtgWorkbook")
                .Select(x => x.PartPositionId).Distinct().ToListAsync()).ToHashSet();
            var rows = (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={qc05}"))).GetProperty("rows").EnumerateArray().ToList();
            var original = rows.First(r => r.GetProperty("position").GetProperty("kind").GetString() == PositionKinds.Serialized
                && r.GetProperty("condition").GetString() == "replaced" && r.GetProperty("predictionSource").GetString() == "workbook"
                && r.GetProperty("currentInstallationId").ValueKind == JsonValueKind.Null
                && !pending.Contains($"position:{r.GetProperty("position").GetProperty("id").GetGuid()}")
                && !touched.Contains(r.GetProperty("position").GetProperty("id").GetGuid()));
            var part = original.GetProperty("position").GetProperty("id").GetGuid();
            var name = original.GetProperty("position").GetProperty("displayName").GetString();
            var latest = DateOnly.Parse(original.GetProperty("replacedOn").GetString()!);
            var path = PathFor(qc05, part);

            // The part is renamed (the import would restore the name) before the request is raised.
            await context.PartPositions.Where(p => p.Id == part).ExecuteUpdateAsync(u => u.SetProperty(p => p.DisplayName, "U2ac renamed"));
            var before = await Current(api, qc05, part);
            var request = await api.Post(path + "/record-replacement", Replacement(before, BusinessDate.Text(latest.AddDays(-20))!, "U2ac: earlier work order"), asUser: member);
            Assert.True(request.Status == HttpStatusCode.Accepted, request.Body.ToString());

            var preview = ((QcPartImportReport)await new QcPartImporter(context, clock).PreviewAsync(default)).Equipment.Single(x => x.Code == "QC05");
            Assert.Equal(baseHeld + 1, preview.Held);
            Assert.Contains("Restore waits: U2ac renamed (pending approval)", preview.HeldNotes!);
            var imported = await new QcPartImporter(context, clock).ImportAsync(default);
            Assert.Equal(baseHeld + 1, imported.Equipment.Single(x => x.Code == "QC05").Held);
            context.ChangeTracker.Clear();
            Assert.Equal("U2ac renamed", (await context.PartPositions.AsNoTracking().SingleAsync(p => p.Id == part)).DisplayName);
            Assert.Equal(State(before), State(await Current(api, qc05, part)));

            await api.ApproveAsync(request);
            var applied = await Current(api, qc05, part);
            Assert.Equal((BusinessDate.Text(latest.AddDays(-20)), "Backdated brand"), (applied.GetProperty("replacedOn").GetString(), applied.GetProperty("brand").GetString()));

            // Void (Admin): the workbook state returns (D-514 / D-520), every history row stays.
            var voided = await api.Ok(api.Post(path + "/void-latest", new { version = Version(applied), reason = "U2ac: entered for the wrong crane" }));
            Assert.Equal(State(original).Split('|')[..^1], State(voided).Split('|')[..^1]);
            var restoredFrom = await context.AuditEntries.AsNoTracking().Where(x => x.Action == "sparepart.workbookRestore" && x.EntityId == part.ToString())
                .OrderByDescending(x => x.Id).Select(x => x.AfterJson).FirstAsync();
            Assert.Equal("workbook", JsonDocument.Parse(restoredFrom!).RootElement.GetProperty("restoredFrom").GetString());
            Assert.Equal(["registerReplacement", "correction"], await context.SparePartConditionHistory.AsNoTracking()
                .Where(x => x.PartPositionId == part && x.Source != "qcWorkbook" && x.Source != "designation").OrderBy(x => x.Revision).Select(x => x.Source).ToListAsync());

            // The first import after the decision restores the name; a repeat is unchanged.
            var released = await new QcPartImporter(context, clock).ImportAsync(default);
            Assert.Equal((1, baseHeld), (released.Equipment.Single(x => x.Code == "QC05").Restored, released.Equipment.Single(x => x.Code == "QC05").Held));
            context.ChangeTracker.Clear();
            Assert.Equal(name, (await context.PartPositions.AsNoTracking().SingleAsync(p => p.Id == part)).DisplayName);
            Assert.Equal("unchanged", (await new QcPartImporter(context, clock).ImportAsync(default)).Outcome);
            Assert.Equal(State(original).Split('|')[..^1], State(await Current(api, qc05, part)).Split('|')[..^1]);
        }
        finally { storage.Delete(recursive: true); }
    }
}
