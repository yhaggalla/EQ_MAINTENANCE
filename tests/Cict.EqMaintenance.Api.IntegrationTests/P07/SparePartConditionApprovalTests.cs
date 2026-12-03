using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Work;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

public sealed class SparePartConditionApprovalTests(P07Database db) : IClassFixture<P07Database>
{
    private static string PathFor(Guid equipment, Guid part) => $"{A}/equipment/{equipment}/positions/{part}/spare-part";
    private static string Register(Guid equipment, Guid part) => $"{A}/spare-parts?equipmentId={equipment}&positionId={part}";
    private static async Task<JsonElement> Current(HttpApi api, Guid equipment, Guid part) =>
        (await api.Ok(api.Get(Register(equipment, part)))).GetProperty("rows")[0];

    private static string NextDate(JsonElement row) => row.GetProperty("nextPredictedReplacement").GetString()!;

    private static object Replacement(JsonElement row, string date) => new { version = Version(row),
        expectedCurrentInstallationId = row.GetProperty("currentInstallationId"), replacedOn = date, itemDescription = "New bearing" };

    [Fact]
    public async Task Extensions_wait_for_an_Eq_approver_while_earlier_dates_apply_immediately()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var head = await db.AddUserAsync(EqRoles.EqTeam);
        await db.SetFixtureSectionHeadAsync(head, "EQ");
        var equipment = await db.EquipmentIdAsync("QC01");
        var part = await db.Next("QC01");
        var row = await api.Ok(api.Post($"{A}/equipment/{equipment}/spare-parts", new { positionId = part.Id, sparePartTypeId = db.SpareTypeId,
            expectedLifeMonthsOverride = 12, condition = "replaced", replacedOn = DaysAgo(20), itemDescription = "Bearing" }));
        var path = PathFor(equipment, part.Id) + "/change-next-replacement";
        var oldDate = row.GetProperty("nextPredictedReplacement").GetString();
        var missing = await api.Post(path, new { version = Version(row), expectedLifeMonths = 18 }, asUser: member);
        Assert.Equal("approval_reason_required", HttpApi.Code(missing.Body));
        var request = new { version = Version(row), expectedLifeMonths = 18, reason = "Expected service life confirmed" };
        var pending = await api.Post(path, request, asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, pending.Status);
        var pendingId = pending.Body.GetProperty("approvalId").GetGuid();
        Assert.Equal(12, (await Current(api, equipment, part.Id)).GetProperty("expectedLifeMonths").GetInt32());
        Assert.Equal(oldDate, (await Current(api, equipment, part.Id)).GetProperty("nextPredictedReplacement").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await api.Post(path, request, asUser: member)).Status);
        var inbox = await api.Ok(api.Get($"{A}/approvals", head));
        var entry = Assert.Single(inbox.GetProperty("pending").EnumerateArray(), item => item.GetProperty("id").GetGuid() == pendingId);
        Assert.Equal(12, entry.GetProperty("oldValue").GetProperty("expectedLifeMonths").GetInt32());
        Assert.Equal(18, entry.GetProperty("requestedValue").GetProperty("expectedLifeMonths").GetInt32());
        Assert.Equal("approval_own_request", HttpApi.Code((await api.Post($"{A}/approvals/{pendingId}/approve", new { }, asUser: member)).Body));
        await api.ApproveAsync(pending, head);
        row = await Current(api, equipment, part.Id);
        Assert.Equal(18, row.GetProperty("expectedLifeMonths").GetInt32());
        Assert.NotEqual(oldDate, row.GetProperty("nextPredictedReplacement").GetString());

        var later = "2090-01-01";
        var dateRequest = new { version = Version(row), nextReplacementOn = later, reason = "Request a later date" };
        var reject = await api.Post(path, dateRequest, asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, reject.Status);
        var rejectId = reject.Body.GetProperty("approvalId").GetGuid();
        var rejectPath = $"{A}/approvals/{rejectId}/reject";
        Assert.Equal((HttpStatusCode)422, (await api.Post(rejectPath, new { }, asUser: head)).Status);
        Assert.Equal("rejected", (await api.Ok(api.Post(rejectPath, new { reason = "Not supported" }, asUser: head))).GetProperty("state").GetString());
        Assert.Equal(Version(row), Version(await Current(api, equipment, part.Id)));
        var headApplied = await api.Ok(api.Post(path, dateRequest, asUser: head));
        Assert.Equal(later, headApplied.GetProperty("nextPredictedReplacement").GetString());
        row = await api.Ok(api.Post(path, new { version = Version(headApplied), nextReplacementOn = "2091-01-01", reason = "Admin fixed date" }));
        Assert.Equal("2091-01-01", row.GetProperty("nextPredictedReplacement").GetString());
        Assert.Equal(2L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ApprovalRequest WHERE TargetId = '{part.Id}' AND State = 'selfAuthorised' AND DecidedById = RequestedById"));
        var early = await api.Ok(api.Post(path, new { version = Version(row), nextReplacementOn = DaysAgo(1) }, asUser: member));
        Assert.Equal("manual", early.GetProperty("predictionSource").GetString());
        Assert.Equal("overdue", early.GetProperty("flag").GetString());
        var filtered = await api.Ok(api.Get(Register(equipment, part.Id) + "&flag=overdue"));
        Assert.Equal(1, filtered.GetProperty("counts").GetProperty("overdue").GetInt32());
        Assert.Single(filtered.GetProperty("rows").EnumerateArray());
        Assert.Equal("version_conflict", HttpApi.Code((await api.Post(path, new { version = Version(row), nextReplacementOn = DaysAgo(2) }, asUser: member)).Body));
    }

    [Fact]
    public async Task Workbook_item_can_be_amended_and_fixed_date_expires_but_the_life_override_stays()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC01");
        var part = await db.Next("QC01");
        var path = PathFor(equipment, part.Id);
        await db.ExecAsync("UPDATE eq.PartPosition SET IsMajorSparePart = 1, SparePartTypeId = {3}, ComponentWorkbookRow = 90000, ComponentWorkbookReplacedOn = {1}, ComponentWorkbookDueOn = {2}, ComponentLifeMonths = 12 WHERE Id = {0}", part.Id, DaysAgo(100), "2080-04-01", db.SpareTypeId);
        await using (var context = db.NewContext())
        {
            context.SparePartConditions.Add(new SparePartCondition { PartPositionId = part.Id, EquipmentId = equipment,
                Condition = "replaced", ReplacedOn = DateOnly.Parse(DaysAgo(100)), LastSource = "qcWorkbook", Revision = 1, UpdatedUtc = DateTime.UtcNow });
            context.SparePartConditionHistory.Add(new SparePartConditionHistory { Id = Guid.CreateVersion7(), PartPositionId = part.Id,
                EquipmentId = equipment, Revision = 1, Source = "qcWorkbook", OccurredUtc = DateTime.UtcNow.AddDays(-200),
                AfterJson = JsonSerializer.Serialize(new { condition = "replaced", replacedOn = DaysAgo(200) }) });
            await context.SaveChangesAsync();
        }
        var row = await Current(api, equipment, part.Id);
        Assert.Equal("workbook", row.GetProperty("predictionSource").GetString());
        Assert.Equal(JsonValueKind.Null, row.GetProperty("currentInstallationId").ValueKind);
        var tooEarly = await api.Post(path + "/amend", new { version = Version(row), currentItemOn = DaysAgo(201), reason = "Before workbook history" }, asUser: member);
        Assert.Equal((HttpStatusCode)422, tooEarly.Status);
        Assert.True(tooEarly.Body.GetProperty("errors").TryGetProperty("currentItemOn", out _));
        var requested = await api.Post(path + "/amend", new { version = Version(row), currentItemOn = DaysAgo(90), brand = "Verified brand",
            itemDescription = "Rear catenary wheel bearing", modelOrPartNumber = "SYN-MODEL", serialNumber = "SYN-SERIAL", reason = "Check the bearing label" }, asUser: member);
        Assert.Equal(Version(row), Version(await Current(api, equipment, part.Id)));
        await api.ApproveAsync(requested);
        row = await Current(api, equipment, part.Id);
        Assert.Equal(DaysAgo(90), row.GetProperty("replacedOn").GetString());
        Assert.Equal("Verified brand", row.GetProperty("brand").GetString());
        Assert.Equal("SYN-MODEL", row.GetProperty("modelOrPartNumber").GetString());
        Assert.Equal("SYN-SERIAL", row.GetProperty("serialNumber").GetString());
        Assert.Equal(DateOnly.Parse(DaysAgo(90)).AddMonths(12).ToString("yyyy-MM-dd"), NextDate(row));
        Assert.Equal(JsonValueKind.Null, row.GetProperty("currentInstallationId").ValueKind);
        var history = await api.Ok(api.Get(path + "/history"));
        var amendment = history.GetProperty("history")[0];
        Assert.Equal("registerAmend", amendment.GetProperty("source").GetString());
        Assert.Equal(DaysAgo(100), amendment.GetProperty("before").GetProperty("replacedOn").GetString());

        await api.Ok(api.Put(path + "/visibility", new { shown = false }, member));
        row = await api.Ok(api.Post(path + "/change-next-replacement", new { version = Version(row), expectedLifeMonths = 10 }, asUser: member));
        Assert.Equal("override", row.GetProperty("expectedLifeSource").GetString());
        Assert.Equal("newPrediction", row.GetProperty("rightCard").GetProperty("basis").GetString());
        row = await api.Ok(api.Post(path + "/change-next-replacement", new { version = Version(row), nextReplacementOn = "2080-01-01", reason = "Fixed for this item" }));
        Assert.Equal("manual", row.GetProperty("predictionSource").GetString());
        row = await api.Ok(api.Post(path + "/record-replacement", Replacement(row, DaysAgo(3)), asUser: member));
        Assert.Equal("life", row.GetProperty("predictionSource").GetString());
        Assert.Equal(10, row.GetProperty("expectedLifeMonths").GetInt32());
        Assert.Equal(DateOnly.Parse(DaysAgo(3)).AddMonths(10).ToString("yyyy-MM-dd"), NextDate(row));
    }

    [Fact]
    public async Task Amend_validates_chronology_and_an_intervening_remarks_edit_makes_an_extension_stale()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var member = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC02");
        var part = await db.Next("QC02");
        var path = PathFor(equipment, part.Id);
        var first = await api.Ok(api.Post($"{A}/equipment/{equipment}/spare-parts", new { positionId = part.Id, sparePartTypeId = db.SpareTypeId,
            condition = "replaced", replacedOn = DaysAgo(40), itemDescription = "Bearing" }));
        var next = await api.Ok(api.Post(path + "/record-replacement", Replacement(first, DaysAgo(20))));
        object Amend(string date) => new { version = Version(next), currentItemOn = date, reason = "Verified the fitting record" };
        Assert.Equal("date_in_future", HttpApi.Code((await api.Post(path + "/amend", Amend(DaysAgo(-1)), asUser: member)).Body));
        var beforePrevious = await api.Post(path + "/amend", Amend(DaysAgo(41)), asUser: member);
        Assert.Equal((HttpStatusCode)422, beforePrevious.Status);
        Assert.True(beforePrevious.Body.GetProperty("errors").TryGetProperty("currentItemOn", out _));
        var amended = await api.Ok(api.Post(path + "/amend", Amend(DaysAgo(30))));
        Assert.Equal(DaysAgo(30), amended.GetProperty("replacedOn").GetString());
        Assert.Equal("out_of_order_installation", HttpApi.Code((await api.Post(path + "/record-replacement", Replacement(amended, DaysAgo(31)))).Body));

        var queued = await api.Post(path + "/change-next-replacement", new { version = Version(amended), nextReplacementOn = "2090-02-01", reason = "Later date" }, asUser: member);
        Assert.Equal(HttpStatusCode.Accepted, queued.Status);
        await api.Ok(api.Post(path + "/remarks", new { version = Version(amended), remarks = "Immediate remark" }, asUser: member));
        var id = queued.Body.GetProperty("approvalId").GetGuid();
        var stale = await api.Post($"{A}/approvals/{id}/approve", new { });
        Assert.Equal(HttpStatusCode.Conflict, stale.Status);
        Assert.Equal("approval_stale", HttpApi.Code(stale.Body));
        var row = await Current(api, equipment, part.Id);
        Assert.Equal(NextDate(amended), NextDate(row));
        Assert.Equal("Immediate remark", row.GetProperty("remarks").GetString());
    }
}
