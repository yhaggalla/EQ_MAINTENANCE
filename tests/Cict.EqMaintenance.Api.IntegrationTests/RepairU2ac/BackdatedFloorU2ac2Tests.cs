using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ac;

/// <summary>
/// Repair-U2ac2 (fixes of the focused review of Repair-U2ac): A1 (D-532) the approval floor of a back-dated date is the later of the
/// latest non-voided app event date and the workbook's item date, so the workbook date keeps gating after an accepted back-dated
/// event (the reviewer's P1 sequence, after an approval, an Admin direct entry and an Admin job completion); A3 (D-533) no back-dated
/// date before the equipment's Commissioned on for any role; A4 (D-534) back-dated job completion lines follow the register's direct
/// rule (Admin / HOD / EQ Section Head) with a required reason kept in the installation.backdated audit.
/// </summary>
public sealed class BackdatedFloorU2ac2Tests(P07Database db) : IClassFixture<P07Database>
{
    private static int workbookRow = 93000;

    private static string PathFor(Guid equipment, Guid part) => $"{A}/equipment/{equipment}/positions/{part}/spare-part";
    private static async Task<JsonElement> Current(HttpApi api, Guid equipment, Guid part) =>
        (await api.Ok(api.Get($"{A}/spare-parts?equipmentId={equipment}&positionId={part}"))).GetProperty("rows")[0];

    private static object Replacement(JsonElement row, string date, string? reason = null) => new
    {
        version = Version(row),
        expectedCurrentInstallationId = row.GetProperty("currentInstallationId").ValueKind == JsonValueKind.Null ? (Guid?)null : row.GetProperty("currentInstallationId").GetGuid(),
        replacedOn = date, itemDescription = "U2ac2 bearing (synthetic)", brand = "U2ac2 brand", quantity = 1, uom = "ea", reason,
    };

    /// <summary>A synthetic workbook part (Replaced on the workbook's last replacement, 100 days ago) without app installation events.</summary>
    private async Task<Guid> WorkbookPartAsync(Guid equipment, string code = "QC01")
    {
        var part = await db.Next(code);
        var replaced = DateOnly.Parse(DaysAgo(100));
        await db.ExecAsync("UPDATE eq.PartPosition SET IsMajorSparePart = 1, SparePartTypeId = {3}, ComponentWorkbookRow = {4}, ComponentWorkbookReplacedOn = {1}, ComponentWorkbookFittedOn = {1}, ComponentWorkbookDueOn = {2}, ComponentLifeMonths = 12 WHERE Id = {0}",
            part.Id, replaced, replaced.AddMonths(12), db.SpareTypeId, Interlocked.Increment(ref workbookRow));
        await using var context = db.NewContext();
        context.SparePartConditions.Add(new SparePartCondition { PartPositionId = part.Id, EquipmentId = equipment, Condition = "replaced", ReplacedOn = replaced,
            Brand = "Workbook brand", LastSource = "qcWorkbook", Revision = 1, UpdatedUtc = DateTime.UtcNow });
        await context.SaveChangesAsync();
        return part.Id;
    }

    /// <summary>The workbook date (100 days ago) still gates a date after an accepted back-dated event: 422 without a reason, 202 with one.</summary>
    private static async Task AssertStillGatedAsync(HttpApi api, Guid equipment, Guid part, string date, TestUser member, string because)
    {
        var row = await Current(api, equipment, part);
        var noReason = await api.Post(PathFor(equipment, part) + "/record-replacement", Replacement(row, date), asUser: member);
        Assert.True(noReason.Status == (HttpStatusCode)422, $"{because}: {noReason.Body}");
        Assert.Equal(("approval_reason_required", DaysAgo(100)), (HttpApi.Code(noReason.Body), noReason.Body.GetProperty("latestRecordedOn").GetString()));
        var requested = await api.Post(PathFor(equipment, part) + "/record-replacement", Replacement(row, date, "U2ac2: " + because), asUser: member);
        Assert.True(requested.Status == HttpStatusCode.Accepted, $"{because}: {requested.Body}");
        Assert.Equal(row.GetProperty("version").GetString(), (await Current(api, equipment, part)).GetProperty("version").GetString());
    }

    [Fact]
    public async Task Backdated_floor_keeps_the_workbook_date_after_an_approved_a_direct_and_a_job_completion_back_dated_event()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC01");
        await using var context = db.NewContext();

        // ---- The reviewer's P1: approve an older replacement (130 days ago), then EQ Team at 110 days ago: 422 / 202, never 200 ----
        var a = await WorkbookPartAsync(equipment);
        var first = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(await Current(api, equipment, a), DaysAgo(130), "Older work order"), asUser: member);
        await api.ApproveAsync(first);
        Assert.Equal(DaysAgo(130), (await Current(api, equipment, a)).GetProperty("replacedOn").GetString());
        var floor = (await work.InstallationsAsync(equipment, a)).GetProperty("dateFloor");
        Assert.Equal((DaysAgo(100), DaysAgo(130)), (floor.GetProperty("latestRecordedOn").GetString(), floor.GetProperty("eventFloorOn").GetString()));
        await AssertStillGatedAsync(api, equipment, a, DaysAgo(110), member, "after an approved back-dated replacement");
        // The second request approved: still gated between the new event (110) and the workbook date (100).
        var second = await context.ApprovalRequests.AsNoTracking().SingleAsync(r => r.TargetKey == $"position:{a}" && r.State == ApprovalRequest.Pending);
        await api.Ok(api.Post($"{A}/approvals/{second.Id}/approve", new { }));
        Assert.Equal(DaysAgo(110), (await Current(api, equipment, a)).GetProperty("replacedOn").GetString());
        // Below the latest app event: refused for everyone, no approval offered, the event date is the floor named.
        var belowEvent = await api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(await Current(api, equipment, a), DaysAgo(120), "Below the event"), asUser: member);
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation", false, DaysAgo(110)), (belowEvent.Status, HttpApi.Code(belowEvent.Body),
            belowEvent.Body.GetProperty("approvalAvailable").GetBoolean(), belowEvent.Body.GetProperty("latestRecordedOn").GetString()));
        await AssertStillGatedAsync(api, equipment, a, DaysAgo(105), member, "between the event and the workbook date");
        await api.Ok(api.Post($"{A}/approvals/{(await context.ApprovalRequests.AsNoTracking().SingleAsync(r => r.TargetKey == $"position:{a}" && r.State == ApprovalRequest.Pending)).Id}/withdraw", new { }, asUser: member));
        // On the workbook date: immediate for an EQ user (no approval row added).
        var onFloor = await api.Ok(api.Post(PathFor(equipment, a) + "/record-replacement", Replacement(await Current(api, equipment, a), DaysAgo(100)), asUser: member));
        Assert.Equal(DaysAgo(100), onFloor.GetProperty("replacedOn").GetString());
        Assert.Equal(3, await context.ApprovalRequests.CountAsync(r => r.TargetKey == $"position:{a}"));

        // ---- After an Admin direct back-dated entry ----
        var b = await WorkbookPartAsync(equipment);
        await api.Ok(api.Post(PathFor(equipment, b) + "/record-replacement", Replacement(await Current(api, equipment, b), DaysAgo(130), "Admin: record found")));
        await AssertStillGatedAsync(api, equipment, b, DaysAgo(115), member, "after an Admin direct entry");

        // ---- After an Admin job completion with a back-dated line ----
        var c = await WorkbookPartAsync(equipment);
        var job = await work.CreateJobAsync(equipment, title: "U2ac2 back-dated completion (synthetic)");
        var done = await api.Post($"{A}/jobs/{Id(job)}/complete", new { version = Version(job), completedOn = Today, completionNote = "Done (synthetic)", lines = new[] { Line(c, DaysAgo(130)) }, reason = "Admin: job card found" });
        Assert.True(done.Status == HttpStatusCode.OK, done.Body.ToString());
        await AssertStillGatedAsync(api, equipment, c, DaysAgo(115), member, "after an Admin job completion");
        // A non-leader job completion in the band keeps the 409 pointing to the register request.
        var job2 = await work.CreateJobAsync(equipment, title: "U2ac2 member completion in the band (synthetic)");
        var memberLine = await work.CompleteAsync(job2, Today, [Line(c, DaysAgo(115), expected: await work.CurrentInstallationAsync(equipment, c))], asUser: member);
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation", true, DaysAgo(100)), (memberLine.Status, HttpApi.Code(memberLine.Body),
            memberLine.Body.GetProperty("approvalAvailable").GetBoolean(), memberLine.Body.GetProperty("latestRecordedOn").GetString()));
    }

    [Fact]
    public async Task Backdated_dates_before_the_commissioned_on_are_refused_for_every_role()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC02");
        var part = await WorkbookPartAsync(equipment, "QC02");
        await db.ExecAsync("UPDATE eq.Equipment SET CommissionedOn = {1} WHERE Id = {0}", equipment, DateOnly.Parse(DaysAgo(120)));
        try
        {
            var row = await Current(api, equipment, part);
            Assert.Equal(DaysAgo(120), (await work.InstallationsAsync(equipment, part)).GetProperty("dateFloor").GetProperty("commissionedOn").GetString());
            foreach (var (user, reason) in new[] { (member, (string?)null), (member, "Old card"), (api.User, "Admin: old card") })
            {
                var refused = await api.Post(PathFor(equipment, part) + "/record-replacement", Replacement(row, DaysAgo(125), reason), asUser: user);
                Assert.Equal(((HttpStatusCode)422, "replacement_before_commissioning", DaysAgo(120)), (refused.Status, HttpApi.Code(refused.Body), refused.Body.GetProperty("commissionedOn").GetString()));
            }
            var job = await work.CreateJobAsync(equipment, title: "U2ac2 line before commissioning (synthetic)");
            var line = await api.Post($"{A}/jobs/{Id(job)}/complete", new { version = Version(job), completedOn = Today, completionNote = "Done (synthetic)", lines = new[] { Line(part, DaysAgo(125)) }, reason = "Admin: old card" });
            Assert.Equal(((HttpStatusCode)422, "replacement_before_commissioning", "lines[0].replacedOn"), (line.Status, HttpApi.Code(line.Body), line.Body.GetProperty("field").GetString()));
            await using var context = db.NewContext();
            Assert.False(await context.ApprovalRequests.AnyAsync(r => r.TargetKey == $"position:{part}"));
            Assert.Equal(0, await context.InstallationEvents.CountAsync(e => e.PartPositionId == part));
            // On / after the Commissioned on but before the workbook date: the normal back-dated path.
            var band = await api.Post(PathFor(equipment, part) + "/record-replacement", Replacement(row, DaysAgo(120)), asUser: member);
            Assert.Equal(((HttpStatusCode)422, "approval_reason_required"), (band.Status, HttpApi.Code(band.Body)));
            // No bound when the Commissioned on is empty.
            await db.ExecAsync("UPDATE eq.Equipment SET CommissionedOn = NULL WHERE Id = {0}", equipment);
            var direct = await api.Ok(api.Post(PathFor(equipment, part) + "/record-replacement", Replacement(row, DaysAgo(125), "Admin: old card")));
            Assert.Equal(DaysAgo(125), direct.GetProperty("replacedOn").GetString());
        }
        finally { await db.ExecAsync("UPDATE eq.Equipment SET CommissionedOn = NULL WHERE Id = {0}", equipment); }
    }

    [Fact]
    public async Task Backdated_job_lines_follow_the_register_direct_rule_with_a_reason_in_the_audit()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var head = await db.AddUserAsync(EqRoles.EqTeam);
        await db.SetFixtureSectionHeadAsync(head, EngineeringHierarchy.Eq);
        var hod = await db.AddUserAsync(EqRoles.EqTeam);
        await db.ExecAsync("UPDATE eq.UserProfile SET EngineeringLevel = 'user' WHERE EngineeringLevel = 'hod'");
        await db.ExecAsync("UPDATE eq.UserProfile SET EngineeringSection = 'FAC', EngineeringLevel = 'hod' WHERE ProfileId = {0}", hod.Binding);
        var equipment = await db.EquipmentIdAsync("QC01");
        await using var context = db.NewContext();
        async Task<string?> AuditReason(Guid part) => await context.AuditEntries.AsNoTracking()
            .Where(x => x.Action == "installation.backdated" && x.EntityId == part.ToString()).Select(x => x.Reason).SingleOrDefaultAsync();

        // EQ Team: 409 pointing to the register request, even with a reason.
        var m = await WorkbookPartAsync(equipment);
        var memberJob = await work.CreateJobAsync(equipment, title: "U2ac2 member back-dated line (synthetic)");
        var refused = await api.Post($"{A}/jobs/{Id(memberJob)}/complete", new { version = Version(memberJob), completedOn = Today, completionNote = "Done (synthetic)", lines = new[] { Line(m, DaysAgo(130)) }, reason = "Member reason" }, asUser: member);
        Assert.Equal((HttpStatusCode.Conflict, "out_of_order_installation", true), (refused.Status, HttpApi.Code(refused.Body), refused.Body.GetProperty("approvalAvailable").GetBoolean()));
        Assert.Contains("Record replacement", refused.Body.GetProperty("title").GetString());

        // Admin: reason required (nothing saved), then accepted with the reason in the audit.
        var adminJob = await work.CreateJobAsync(equipment, title: "U2ac2 admin back-dated line (synthetic)");
        var noReason = await work.CompleteAsync(adminJob, Today, [Line(m, DaysAgo(130))]);
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required", "reason", DaysAgo(100)), (noReason.Status, HttpApi.Code(noReason.Body),
            noReason.Body.GetProperty("field").GetString(), noReason.Body.GetProperty("latestRecordedOn").GetString()));
        Assert.Equal(0, await context.InstallationEvents.CountAsync(e => e.PartPositionId == m));
        Assert.NotEqual("completed", (await work.JobAsync(adminJob)).GetProperty("workStatus").GetString());
        var adminDone = await api.Post($"{A}/jobs/{Id(adminJob)}/complete", new { version = Version(adminJob), completedOn = Today, completionNote = "Done (synthetic)", lines = new[] { Line(m, DaysAgo(130)) }, reason = "Admin: job card found" });
        Assert.True(adminDone.Status == HttpStatusCode.OK, adminDone.Body.ToString());
        Assert.Equal("Admin: job card found", await AuditReason(m));

        // EQ Section Head (complete) and HOD (progress 100 %) likewise.
        var s = await WorkbookPartAsync(equipment);
        var headJob = await work.CreateJobAsync(equipment, title: "U2ac2 section head back-dated line (synthetic)");
        var headDone = await api.Post($"{A}/jobs/{Id(headJob)}/complete", new { version = Version(headJob), completedOn = Today, completionNote = "Done (synthetic)", lines = new[] { Line(s, DaysAgo(125)) }, reason = "Section Head: card found" }, asUser: head);
        Assert.True(headDone.Status == HttpStatusCode.OK, headDone.Body.ToString());
        Assert.Equal("Section Head: card found", await AuditReason(s));
        var h = await WorkbookPartAsync(equipment);
        var hodJob = await work.CreateJobAsync(equipment, title: "U2ac2 HOD back-dated line (synthetic)");
        var hodNoReason = await api.Post($"{A}/jobs/{Id(hodJob)}/progress", new { version = Version(hodJob), percent = 100, workDate = Today, note = "Done (synthetic)", lines = new[] { Line(h, DaysAgo(125)) } }, asUser: hod);
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required"), (hodNoReason.Status, HttpApi.Code(hodNoReason.Body)));
        var hodDone = await api.Post($"{A}/jobs/{Id(hodJob)}/progress", new { version = Version(hodJob), percent = 100, workDate = Today, note = "Done (synthetic)", lines = new[] { Line(h, DaysAgo(125)) }, reason = "HOD: card found" }, asUser: hod);
        Assert.True(hodDone.Status == HttpStatusCode.OK, hodDone.Body.ToString());
        Assert.Equal(("completed", "HOD: card found"), ((await work.JobAsync(hodJob)).GetProperty("workStatus").GetString(), await AuditReason(h)));

        // A line on or after the floor needs no reason (unchanged).
        var later = await WorkbookPartAsync(equipment);
        var laterJob = await work.CreateJobAsync(equipment, title: "U2ac2 line after the floor (synthetic)");
        Assert.Equal(HttpStatusCode.OK, (await work.CompleteAsync(laterJob, Today, [Line(later, DaysAgo(90))], asUser: member)).Status);
        Assert.Null(await AuditReason(later));
    }
}
