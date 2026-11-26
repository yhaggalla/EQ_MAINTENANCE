using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Domain.Access;
using Microsoft.EntityFrameworkCore;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

public sealed class ApprovalTests(P07Database db) : IClassFixture<P07Database>
{
    [Fact]
    public async Task Proposed_job_dates_type_projects_spares_and_technical_values_leave_current_records_intact_until_approval()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var requester = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC02");
        var job = await work.CreateJobAsync(equipment, "repair", asUser: requester, title: "Synthetic date control");
        var jobPath = $"{A}/jobs/{Id(job)}";
        object Edit(JsonElement current, string date) => new { version = Version(current), target = new { level = "equipment" }, kind = "repair", title = "Synthetic date control", plannedOn = date };
        var original = await api.Ok(api.Put(jobPath, Edit(job, DaysAgo(3)), requester));
        var earlier = await api.Put(jobPath, Edit(original, DaysAgo(4)), requester);
        Assert.Equal(HttpStatusCode.OK, earlier.Status);
        var later = await api.SendAsync(HttpMethod.Put, jobPath, Edit(earlier.Body, DaysAgo(2)), asUser: requester, approvalReason: "Access moved by two days");
        Assert.Equal(DaysAgo(4), (await work.JobAsync(job)).GetProperty("plannedOn").GetString());
        await api.ApproveAsync(later);
        Assert.Equal(DaysAgo(2), (await work.JobAsync(job)).GetProperty("plannedOn").GetString());

        var project = new { equipmentTypeCode = "QC", target = new { level = "equipment" }, kind = "project", title = "Approval-only type project", initialStatus = "pending" };
        var jobCount = await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job WHERE Title = 'Approval-only type project'");
        var submitted = await api.SendAsync(HttpMethod.Post, $"{A}/jobs", project, asUser: requester, approvalReason: "Fleet-wide inspection");
        Assert.Equal(jobCount, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job WHERE Title = 'Approval-only type project'"));
        await api.ApproveAsync(submitted);
        Assert.Equal(jobCount + 1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job WHERE Title = 'Approval-only type project'"));

        var position = await db.Next("QC02");
        var spare = await api.Ok(api.Post($"{A}/equipment/{equipment}/spare-parts", new { positionId = position.Id, sparePartTypeId = db.SpareTypeId,
            condition = "replaced", replacedOn = DaysAgo(6), itemDescription = "Synthetic spare" }, asUser: requester));
        var amend = await api.Post($"{A}/equipment/{equipment}/positions/{position.Id}/spare-part/amend",
            new { version = spare.GetProperty("version").GetString(), serialNumber = "APPROVAL-42", reason = "Correct the number" }, asUser: requester);
        Assert.Equal(0L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartCondition WHERE PartPositionId = '{position.Id}' AND SerialNumber = 'APPROVAL-42'"));
        await api.ApproveAsync(amend);
        Assert.Equal(1L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartCondition WHERE PartPositionId = '{position.Id}' AND SerialNumber = 'APPROVAL-42'"));

        const string parameter = "total-lift-height";
        var data = await api.Ok(api.Get($"{A}/eq/technical-data", requester));
        var modelId = data.GetProperty("model").GetProperty("id").GetGuid();
        var firstValue = await api.Post($"{A}/eq/technical-data/values", new { modelId, parameterCode = parameter, value = "63.5", reason = "Field measurement" }, asUser: requester);
        Assert.Equal(HttpStatusCode.Created, firstValue.Status);
        var currentValue = firstValue.Body.GetProperty("id").GetGuid();
        var key = $"parameter:{modelId}:{parameter}";
        Assert.Equal(0L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ApprovalRequest WHERE TargetKey = '{key}'"));
        var technical = await api.Post($"{A}/eq/technical-data/values", new { modelId, parameterCode = parameter, value = "64", reason = "Follow-up measurement", expectedCurrentValueId = currentValue }, asUser: requester);
        Assert.Equal(1L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ParameterValue WHERE Id = '{currentValue}' AND IsCurrent = 1 AND NumericValue = 63.5"));
        await api.ApproveAsync(technical);
        Assert.Equal(1L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = '{parameter}' AND IsCurrent = 1 AND NumericValue = 64"));

        var replacementPosition = await db.Next("QC02");
        var replacement = await work.CreateJobAsync(equipment, target: new { level = "part", partPositionId = replacementPosition.Id }, initial: "current");
        var completed = await work.CompletedAsync(replacement, DaysAgo(1), Line(replacementPosition.Id, DaysAgo(5)));
        var replacedLine = completed.GetProperty("lines")[0];
        var corrected = await api.Ok(api.Post($"{A}/jobs/{Id(completed)}/corrections", new
        {
            version = Version(completed), reason = "Correct the recorded date",
            lineAmendments = new[] { new { lineId = replacedLine.GetProperty("id").GetGuid(), lineVersion = replacedLine.GetProperty("version").GetString(), replacedOn = DaysAgo(3) } },
        }));
        Assert.Equal(DaysAgo(3), corrected.GetProperty("job").GetProperty("lines")[0].GetProperty("replacedOn").GetString());
        await using var context = db.NewContext();
        Assert.True(await context.ApprovalRequests.AnyAsync(row => row.TargetKey == $"job:{Id(completed)}" && row.Operation == "job.correct" && row.State == "selfAuthorised"));
    }

    [Fact]
    public async Task Clearing_a_due_date_and_later_replacement_keep_the_prior_due_date_approval_boundary()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var requester = await db.AddUserAsync(EqRoles.EqTeam);
        var equipment = await db.EquipmentIdAsync("QC02");
        var job = await work.CreateJobAsync(equipment, "repair", asUser: requester, title: "Clear due date approval");
        var path = $"{A}/jobs/{Id(job)}";
        object Edit(JsonElement current, string? date) => new { version = Version(current), target = new { level = "equipment" }, kind = "repair", title = "Clear due date approval", plannedOn = date };
        var dated = await api.Ok(api.Put(path, Edit(job, DaysAgo(3)), requester));
        Assert.Equal("approval_reason_required", HttpApi.Code((await api.Put(path, Edit(dated, null), requester)).Body));
        var clear = await api.SendAsync(HttpMethod.Put, path, Edit(dated, null), asUser: requester, approvalReason: "Await a new work window");
        Assert.Equal(HttpStatusCode.Accepted, clear.Status);
        Assert.Equal(DaysAgo(3), (await work.JobAsync(job)).GetProperty("plannedOn").GetString());
        Assert.Equal("approval_reason_required", HttpApi.Code((await api.Put(path, Edit(dated, DaysAgo(1)), requester)).Body));
        await api.ApproveAsync(clear);
        var cleared = await work.JobAsync(job);
        Assert.Equal(JsonValueKind.Null, cleared.GetProperty("plannedOn").ValueKind);
        var later = await api.SendAsync(HttpMethod.Put, path, Edit(cleared, DaysAgo(1)), asUser: requester, approvalReason: "Confirm later work window");
        Assert.Equal(HttpStatusCode.Accepted, later.Status);
        Assert.Equal(JsonValueKind.Null, (await work.JobAsync(job)).GetProperty("plannedOn").ValueKind);
        await api.ApproveAsync(later);
        Assert.Equal(DaysAgo(1), (await work.JobAsync(job)).GetProperty("plannedOn").GetString());
    }

    [Fact]
    public async Task Hierarchy_and_return_to_service_apply_with_scope_version_separation_and_audit()
    {
        db.RequireDb();
        var work = await Work.StartAsync(db, role: EqRoles.Admin);
        using var host = work.Factory;
        var api = work.Api;
        var requester = await db.AddUserAsync(EqRoles.EqTeam);
        var eqHead = await db.AddUserAsync(EqRoles.EqTeam);
        var facHead = await db.AddUserAsync(EqRoles.FacTeam);
        var hod = await db.AddUserAsync(EqRoles.FacTeam);
        var management = await db.AddUserAsync(EqRoles.Management);
        var equipment = await db.EquipmentIdAsync("QC01");
        const string hierarchy = A + "/admin/access/hierarchy";
        const string inbox = A + "/approvals";
        var target = $"{A}/equipment/{equipment}";

        Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Assign(TestUser person, string section, string level, long version = 0, TestUser? actor = null) =>
            api.Put($"{hierarchy}/{person.Binding}", new { section, level, version, reason = "Synthetic assignment" }, actor);
        var wrongFacTeam = await Assign(eqHead, "FAC", "sectionHead");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, wrongFacTeam.Status);
        Assert.Contains("FAC Team or Admin Portal role", wrongFacTeam.Body.GetProperty("errors").GetProperty("level")[0].GetString());
        var wrongEqTeam = await Assign(facHead, "EQ", "sectionHead");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, wrongEqTeam.Status);
        Assert.Contains("EQ Team or Admin Portal role", wrongEqTeam.Body.GetProperty("errors").GetProperty("level")[0].GetString());
        await api.Ok(Assign(eqHead, "EQ", "sectionHead"));
        await api.Ok(Assign(facHead, "FAC", "sectionHead"));
        await api.Ok(Assign(hod, "FAC", "hod"));
        Assert.Equal("hierarchy_slot_taken", HttpApi.Code((await Assign(requester, "EQ", "sectionHead")).Body));
        Assert.Equal("hierarchy_slot_taken", HttpApi.Code((await Assign(requester, "EQ", "hod")).Body));
        Assert.Equal("version_conflict", HttpApi.Code((await Assign(eqHead, "EQ", "user")).Body));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Assign(management, "EQ", "hod")).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await Assign(requester, "EQ", "user", actor: eqHead)).Status);
        await api.Ok(Assign(requester, "EQ", "user"));

        async Task<JsonElement> ReadStatus() => (await api.Ok(api.Get($"{target}/status-history"))).GetProperty("status");
        async Task<Guid> CurrentVersion() => (await ReadStatus()).GetProperty("currentChangeId").GetGuid();
        Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Change(string status, Guid version, TestUser actor, string? reason = "Synthetic inspection", Guid? key = null) =>
            api.Post($"{target}/status", new { status, reason, expectedCurrentStatusChangeId = version }, key, actor);
        Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> Decide(Guid id, string action, TestUser actor, string? reason = null) =>
            api.Post($"{inbox}/{id}/{action}", new { reason }, asUser: actor);
        async Task<Guid> Raise(Guid version, Guid? key = null)
        {
            var (status, body, _) = await Change("readyForOps", version, requester, key: key);
            Assert.Equal(HttpStatusCode.Accepted, status);
            return body.GetProperty("approvalId").GetGuid();
        }

        Assert.Equal(HttpStatusCode.Created, (await Change("isolated", await CurrentVersion(), requester)).Status);
        var isolated = await CurrentVersion();
        Assert.Equal("approval_reason_required", HttpApi.Code((await Change("readyForOps", isolated, requester, reason: null)).Body));
        Assert.Equal("approval_reason_required", HttpApi.Code((await Change("readyForOps", isolated, eqHead, reason: null)).Body));
        Assert.Equal(HttpStatusCode.Forbidden, (await Change("readyForOps", isolated, management)).Status);
        Assert.Equal(isolated, await CurrentVersion());
        var key = Guid.NewGuid();
        var pending = await Raise(isolated, key);
        Assert.Equal(pending, await Raise(isolated, key));
        Assert.Equal(isolated, await CurrentVersion());
        foreach (var approver in new[] { eqHead, hod, api.User })
            Assert.Contains((await api.Ok(api.Get(inbox, approver))).GetProperty("pending").EnumerateArray(), row => row.GetProperty("id").GetGuid() == pending);
        Assert.Equal(0, (await api.Ok(api.Get(inbox, facHead))).GetProperty("count").GetInt32());
        Assert.Equal(HttpStatusCode.Forbidden, (await api.Get(inbox, management)).Status);
        var markers = (await api.Ok(api.Get($"{inbox}/pending-targets", management))).GetProperty("items");
        Assert.Contains(markers.EnumerateArray(), row => row.GetProperty("targetKey").GetString() == $"equipment:{equipment}");
        Assert.Equal(HttpStatusCode.Forbidden, (await Decide(pending, "approve", management)).Status);
        Assert.Equal("approval_forbidden", HttpApi.Code((await Decide(pending, "approve", facHead)).Body));
        Assert.Equal("approval_own_request", HttpApi.Code((await Decide(pending, "approve", requester)).Body));
        Assert.Equal("approval_forbidden", HttpApi.Code((await Decide(pending, "withdraw", eqHead)).Body));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await Decide(pending, "reject", eqHead)).Status);
        await api.Ok(Decide(pending, "reject", eqHead, "Synthetic rejection"));
        var withdrawn = await Raise(isolated);
        await api.Ok(Decide(withdrawn, "withdraw", requester));
        var approved = await Raise(isolated);
        await api.Ok(Decide(approved, "approve", hod));
        Assert.Equal("readyForOps", (await ReadStatus()).GetProperty("current").GetString());

        await api.Ok(Change("isolated", await CurrentVersion(), requester));
        isolated = await CurrentVersion();
        var stale = await Raise(isolated);
        Assert.Equal(HttpStatusCode.Created, (await Change("readyForOps", isolated, eqHead)).Status);
        var directVersion = await CurrentVersion();
        var fault = await Decide(stale, "approve", eqHead);
        Assert.Equal(HttpStatusCode.Conflict, fault.Status);
        Assert.Equal("approval_stale", HttpApi.Code(fault.Body));
        Assert.Equal(directVersion, await CurrentVersion());
        await using var context = db.NewContext();
        var rows = await context.ApprovalRequests.AsNoTracking().Where(row => row.EquipmentId == equipment).ToListAsync();
        Assert.Equal("pending", rows.Single(row => row.Id == stale).State);
        Assert.Contains(rows, row => row.State == "selfAuthorised" && row.RequestedById == eqHead.Binding && row.DecidedById == eqHead.Binding);
        Assert.Contains(rows, row => row.Id == approved && row.RequestedById == requester.Binding && row.DecidedById == hod.Binding);
        Assert.Equal(2L, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE EntityId = '{approved}'"));
    }
}
