using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.P07.Work;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P07;

/// <summary>
/// Special-job lifecycle against the real disposable SQL Server through the real host pipeline: JOB01, JOB03, JOB07, JOB11, JOB12,
/// AUTH03/S11 write denials.
/// </summary>
public class JobLifecycleTests(P07Database db) : IClassFixture<P07Database>
{
    [Fact]
    public async Task Pending_to_current_to_completed_and_direct_historical_completion_persist_after_reload()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        var qc1 = await db.EquipmentIdAsync("QC01");
        Guid jobA, jobB;
        string createdUtcB;
        using (w.Factory)
        {
            var a = await w.CreateJobAsync(qc1, "repair", title: "Brake inspection and repair (synthetic)");
            Assert.Equal("pending", a.GetProperty("workStatus").GetString());
            Assert.Equal(0, a.GetProperty("progressPercent").GetInt32());
            var started = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(a)}/start", new { version = Version(a) }));
            Assert.Equal("current", started.GetProperty("workStatus").GetString());
            var done = await w.CompletedAsync(started, Today);
            Assert.Equal("completed", done.GetProperty("workStatus").GetString());
            jobA = Guid.Parse(Id(a));

            // Already-performed work: Pending -> Completed directly with a date-only historical work date (JOB01, JOB11).
            var b = await w.CreateJobAsync(qc1, "repair", title: "Historical gearbox repair (synthetic back-entry)");
            jobB = Guid.Parse(Id(b));
            createdUtcB = b.GetProperty("createdUtc").GetString()!;
            var (future, fb, _) = await w.CompleteAsync(b, DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)).AddDays(1).ToString("yyyy-MM-dd"), []);
            Assert.Equal((HttpStatusCode)422, future);
            Assert.Equal("date_in_future", HttpApi.Code(fb));
            var (old, ob, _) = await w.CompleteAsync(b, "1999-12-31", []);
            Assert.Equal((HttpStatusCode)422, old);
            Assert.Equal("validation_failed", HttpApi.Code(ob));
            var (noNote, nb, _) = await w.CompleteAsync(b, DaysAgo(400), [], note: " ");
            Assert.Equal((HttpStatusCode)422, noNote);
            Assert.Equal("validation_failed", HttpApi.Code(nb));
            Assert.Equal("pending", (await w.JobAsync(b)).GetProperty("workStatus").GetString()); // refusals wrote nothing
            var hist = await w.CompletedAsync(b, DaysAgo(400));
            Assert.Equal(DaysAgo(400), hist.GetProperty("completedOn").GetString());
            var completedUtc = hist.GetProperty("completion").GetProperty("completedUtc").GetDateTime();
            Assert.True((DateTime.UtcNow - completedUtc).TotalMinutes < 5, "the audit instant is the entry time");
            Assert.NotEqual(DaysAgo(400), DateOnly.FromDateTime(completedUtc.AddMinutes(330)).ToString("yyyy-MM-dd")); // work date never replaced by entry time
        }

        // A new host on the same database: persisted state, history events and the correct work columns.
        var w2 = await Work.StartAsync(db, role: EqRoles.Management);
        using (w2.Factory)
        {
            var a = await w2.Api.Ok(w2.Api.Get($"{A}/jobs/{jobA}"));
            Assert.Equal("completed", a.GetProperty("workStatus").GetString());
            Assert.Equal(new[] { "created", "started", "completed" }, a.GetProperty("progress").EnumerateArray().Select(e => e.GetProperty("kind").GetString()).ToArray());
            var b = await w2.Api.Ok(w2.Api.Get($"{A}/jobs/{jobB}"));
            Assert.Equal(DaysAgo(400), b.GetProperty("completedOn").GetString());
            Assert.Equal(createdUtcB, b.GetProperty("createdUtc").GetString());
            var completed = await w2.Api.Ok(w2.Api.Get($"{A}/jobs?status=completed&equipmentId={qc1}"));
            Assert.Contains(completed.GetProperty("items").EnumerateArray(), j => j.GetProperty("id").GetGuid() == jobB);
            var pending = await w2.Api.Ok(w2.Api.Get($"{A}/jobs?status=pending&equipmentId={qc1}"));
            Assert.DoesNotContain(pending.GetProperty("items").EnumerateArray(), j => j.GetProperty("id").GetGuid() == jobB);
        }
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'job.complete' AND EntityId = '{jobB}'"));
    }

    [Fact]
    public async Task Management_and_FAC_Team_cannot_write_and_EQ_Team_cannot_use_Admin_work_commands()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var job = await w.CreateJobAsync(qc1, "repair");
        var done = await w.CompletedAsync(await w.CreateJobAsync(qc1, "repair"), Today);
        var pos = await db.Next("QC01");
        var before = await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job") + await db.ScalarAsync("SELECT COUNT(*) FROM eq.OperationalStatusChange") + await db.ScalarAsync("SELECT COUNT(*) FROM eq.SparePartConditionHistory");
        foreach (var role in new[] { EqRoles.Management, EqRoles.FacTeam })
        {
            var user = await db.AddUserAsync(role);
            async Task Denied(Task<(HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw)> call)
            {
                var (s, b, _) = await call;
                Assert.Equal(HttpStatusCode.Forbidden, s);
                Assert.Equal("forbidden_role", HttpApi.Code(b));
            }
            await Denied(w.Api.Post($"{A}/jobs", new { equipmentId = qc1, target = new { level = "equipment" }, kind = "repair", title = "x", initialStatus = "pending" }, asUser: user));
            await Denied(w.Api.Post($"{A}/jobs/{Id(job)}/start", new { version = Version(job) }, asUser: user));
            await Denied(w.CompleteAsync(job, Today, [], asUser: user));
            await Denied(w.Api.Post($"{A}/jobs/{Id(job)}/cancel", new { version = Version(job), reason = "x" }, asUser: user));
            await Denied(w.Api.Put($"{A}/jobs/{Id(job)}/display", new { version = Version(job), showOnDashboard = false, reason = (string?)null }, user));
            await Denied(w.Api.Post($"{A}/equipment/{qc1}/status", new { status = "isolated", reason = "x", expectedCurrentStatusChangeId = Guid.NewGuid() }, asUser: user));
            await Denied(w.Api.Post($"{A}/equipment/{qc1}/spare-parts", new { positionId = pos.Id, sparePartTypeId = db.SpareTypeId, condition = "keep" }, asUser: user));
            await Denied(w.Api.Post($"{A}/jobs/{Id(done)}/reopen", new { version = Version(done), reason = "x" }, asUser: user));
        }
        var mgmt = await db.AddUserAsync(EqRoles.Management);
        Assert.Equal(HttpStatusCode.OK, (await w.Api.Get($"{A}/jobs", mgmt)).Status); // read-only access stays
        // EQ Team holds eq.work but not eq.work.admin.
        var (r1, b1, _) = await w.Api.Post($"{A}/jobs/{Id(done)}/reopen", new { version = Version(done), reason = "x" });
        Assert.Equal(HttpStatusCode.Forbidden, r1);
        Assert.Equal("forbidden_role", HttpApi.Code(b1));
        var (r2, _, _) = await w.Api.Post($"{A}/jobs/{Id(done)}/corrections", new { version = Version(done), reason = "x", job = new { title = "y" } });
        Assert.Equal(HttpStatusCode.Forbidden, r2);
        var (r3, _, _) = await w.Api.Post($"{A}/equipment/{qc1}/positions/{pos.Id}/spare-part/void-latest", new { version = "AAAAAAAAAAA=", reason = "x" });
        Assert.Equal(HttpStatusCode.Forbidden, r3);
        var after = await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job") + await db.ScalarAsync("SELECT COUNT(*) FROM eq.OperationalStatusChange") + await db.ScalarAsync("SELECT COUNT(*) FROM eq.SparePartConditionHistory");
        Assert.Equal(before, after);
    }

    [Fact]
    public async Task Targets_are_validated_on_the_server_and_equipment_level_work_is_not_copied_into_mechanisms()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var other = await db.Next("QC02");
        var own = await db.Next("QC01");
        var mine = await db.SameKeyOn("QC01", other.Key);
        async Task Refused(object target, string code)
        {
            var (s, b, _) = await w.Api.Post($"{A}/jobs", new { equipmentId = qc1, target, kind = "repair", title = "Mismatch probe", initialStatus = "pending" });
            Assert.Equal((HttpStatusCode)422, s);
            Assert.Equal(code, HttpApi.Code(b));
        }
        var jobsBefore = await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job");
        await Refused(new { level = "main", mainInstanceId = other.Main }, "target_not_in_equipment");
        await Refused(new { level = "sub", subInstanceId = other.Sub }, "target_not_in_equipment");
        await Refused(new { level = "part", partPositionId = other.Id }, "target_not_in_equipment");
        await Refused(new { level = "part", partPositionId = own.Id, subInstanceId = other.Sub }, "target_not_in_equipment");
        Assert.Equal(jobsBefore, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Job"));

        // A targeted job carries the correct ancestor chain; an equipment-level job has none and is not listed under a mechanism.
        var part = await w.CreateJobAsync(qc1, "repair", new { level = "part", partPositionId = mine.Id });
        var crumbs = part.GetProperty("target").GetProperty("breadcrumb").EnumerateArray().Select(c => c.GetProperty("level").GetString()).ToArray();
        Assert.Equal(new[] { "equipment", "main", "sub", "part" }, crumbs);
        Assert.Equal(mine.Main, part.GetProperty("target").GetProperty("mainInstanceId").GetGuid());
        var general = await w.CreateJobAsync(qc1, "repair", title: "General equipment work (synthetic)");
        var mainCode = part.GetProperty("target").GetProperty("breadcrumb")[1].GetProperty("code").GetString();
        var underMain = await w.Api.Ok(w.Api.Get($"{A}/jobs?equipmentId={qc1}&mainCode={mainCode}&includeCancelled=true"));
        Assert.Contains(underMain.GetProperty("items").EnumerateArray(), j => j.GetProperty("id").GetString() == Id(part));
        Assert.DoesNotContain(underMain.GetProperty("items").EnumerateArray(), j => j.GetProperty("id").GetString() == Id(general));
        var all = await w.Api.Ok(w.Api.Get($"{A}/jobs?equipmentId={qc1}&q={Uri.EscapeDataString(general.GetProperty("number").GetString()!)}"));
        Assert.Single(all.GetProperty("items").EnumerateArray());

        // A type-wide job: one record that both active QCs see once, and no copy per equipment.
        await db.SetFixtureSectionHeadAsync(w.Api.User, "EQ");
        var (ts, tw, _) = await w.Api.SendAsync(HttpMethod.Post, $"{A}/jobs", new { equipmentId = (Guid?)null, equipmentTypeCode = "QC", target = new { level = "equipment" }, kind = "project", title = "Fleet-wide QC project (synthetic)", initialStatus = "current" }, approvalReason: "Fleet-wide project scope");
        Assert.Equal(HttpStatusCode.Created, ts);
        foreach (var code in new[] { "QC01", "QC02" })
        {
            var list = await w.Api.Ok(w.Api.Get($"{A}/jobs?equipmentId={await db.EquipmentIdAsync(code)}&q={Uri.EscapeDataString(tw.GetProperty("number").GetString()!)}"));
            Assert.Single(list.GetProperty("items").EnumerateArray());
        }
        var (tp, tb, _) = await w.Api.Post($"{A}/jobs", new { equipmentId = (Guid?)null, equipmentTypeCode = "QC", target = new { level = "main", mainInstanceId = own.Main }, kind = "project", title = "x", initialStatus = "pending" });
        Assert.Equal((HttpStatusCode)422, tp);
        Assert.Equal("validation_failed", HttpApi.Code(tb));
    }

    [Fact]
    public async Task Cancellation_by_creator_other_EQ_Team_user_Admin_and_of_completed_work()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var eq2 = await db.AddUserAsync(EqRoles.EqTeam);
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var mineJob = await w.CreateJobAsync(qc1, "repair", title: "Cancel by creator (synthetic)");
        var othersJob = await w.CreateJobAsync(qc1, "repair", asUser: eq2, title: "Created by another EQ Team user (synthetic)");

        var (s1, b1, _) = await w.Api.Post($"{A}/jobs/{Id(othersJob)}/cancel", new { version = Version(othersJob), reason = "Not mine" });
        Assert.Equal(HttpStatusCode.Forbidden, s1);
        Assert.Equal("not_job_creator", HttpApi.Code(b1));
        var (s2, b2, _) = await w.Api.Post($"{A}/jobs/{Id(mineJob)}/cancel", new { version = Version(mineJob), reason = "  " });
        Assert.Equal((HttpStatusCode)422, s2);
        Assert.Equal("reason_required", HttpApi.Code(b2));
        await w.Api.ApproveAsync(await w.Api.Post($"{A}/jobs/{Id(mineJob)}/cancel", new { version = Version(mineJob), reason = "Duplicate entry (synthetic)" }), admin);
        var cancelled = await w.JobAsync(mineJob);
        Assert.True(cancelled.GetProperty("isCancelled").GetBoolean());
        Assert.Equal("pending", cancelled.GetProperty("workStatus").GetString()); // separate marker, not a fourth work status
        Assert.Equal("Duplicate entry (synthetic)", cancelled.GetProperty("cancellation").GetProperty("reason").GetString());
        Assert.Equal(w.Api.User.Binding, cancelled.GetProperty("cancellation").GetProperty("by").GetProperty("profileId").GetGuid());
        var admins = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(othersJob)}/cancel", new { version = Version(othersJob), reason = "Admin cancels any uncompleted job (synthetic)" }, asUser: admin));
        Assert.True(admins.GetProperty("isCancelled").GetBoolean());

        var q = Uri.EscapeDataString(mineJob.GetProperty("number").GetString()!);
        Assert.Empty((await w.Api.Ok(w.Api.Get($"{A}/jobs?q={q}"))).GetProperty("items").EnumerateArray());
        Assert.Single((await w.Api.Ok(w.Api.Get($"{A}/jobs?q={q}&includeCancelled=true"))).GetProperty("items").EnumerateArray());
        var counts = await w.Api.Ok(w.Api.Get($"{A}/jobs/board-counts?q={q}"));
        Assert.Equal(1, counts.GetProperty("cancelled").GetInt32());
        Assert.Equal(0, counts.GetProperty("completed").GetInt32() + counts.GetProperty("pending").GetInt32());
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.Job WHERE Id = '{Id(mineJob)}' AND IsCancelled = 1")); // never hard-deleted

        var done = await w.CompletedAsync(await w.CreateJobAsync(qc1, "repair"), Today);
        foreach (var user in new[] { w.Api.User, admin })
        {
            var (s, b, _) = await w.Api.Post($"{A}/jobs/{Id(done)}/cancel", new { version = Version(done), reason = "Try to cancel completed work" }, asUser: user);
            Assert.Equal(HttpStatusCode.Conflict, s);
            Assert.Equal("job_completed", HttpApi.Code(b));
        }
    }

    [Fact]
    public async Task Two_concurrent_editors_one_wins_and_the_other_gets_a_conflict_with_the_current_record()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var qc1 = await db.EquipmentIdAsync("QC01");
        var eq2 = await db.AddUserAsync(EqRoles.EqTeam);
        var job = await w.CreateJobAsync(qc1, "replacement", title: "Two editors (synthetic)");
        object Edit(string title) => new { version = Version(job), target = new { level = "equipment" }, kind = "replacement", title, description = (string?)null, priority = "high", plannedOn = (string?)null, responsiblePerson = (string?)null };
        var results = await Task.WhenAll(w.Api.Put($"{A}/jobs/{Id(job)}", Edit("Edited by user one")), w.Api.Put($"{A}/jobs/{Id(job)}", Edit("Edited by user two"), eq2));
        Assert.Single(results, r => r.Status == HttpStatusCode.OK);
        var loser = Assert.Single(results, r => r.Status == HttpStatusCode.Conflict);
        Assert.Equal("version_conflict", HttpApi.Code(loser.Body));
        Assert.Equal(JsonValueKind.Object, loser.Body.GetProperty("current").ValueKind); // reload/review path
        var winner = results.Single(r => r.Status == HttpStatusCode.OK).Body;
        Assert.Equal(winner.GetProperty("title").GetString(), (await w.JobAsync(job)).GetProperty("title").GetString());

        // Two completions with different keys from the same version: exactly one completion and one installation event.
        var pos = await db.Next("QC01");
        var fresh = await w.JobAsync(job);
        var both = await Task.WhenAll(
            w.CompleteAsync(fresh, Today, [Line(pos.Id, Today, item: "Motor from user one")]),
            w.CompleteAsync(fresh, Today, [Line(pos.Id, Today, item: "Motor from user two")], asUser: eq2));
        Assert.Single(both, r => r.Status == HttpStatusCode.OK);
        var second = Assert.Single(both, r => r.Status == HttpStatusCode.Conflict);
        Assert.Contains(HttpApi.Code(second.Body), new[] { "version_conflict", "job_already_completed" });
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.InstallationEvent WHERE PartPositionId = '{pos.Id}'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ReplacementLine WHERE JobId = '{Id(job)}'"));
    }

    [Fact]
    public async Task Progress_updates_append_history_and_100_percent_completes_through_the_atomic_path()
    {
        db.RequireDb();
        var w = await Work.StartAsync(db);
        using var host = w.Factory;
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var qc1 = await db.EquipmentIdAsync("QC01");
        var pos = await db.Next("QC01");
        var job = await w.CreateJobAsync(qc1, "replacement", title: "Progressed replacement (synthetic)");
        var p40 = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(job)}/progress", new { version = Version(job), percent = 40, workDate = DaysAgo(3), note = "Dismantled (synthetic)" }));
        Assert.Equal("current", p40.GetProperty("workStatus").GetString()); // positive progress starts Pending work
        var p30 = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(p40)}/progress", new { version = Version(p40), percent = 30, workDate = DaysAgo(2), note = "Revised estimate (synthetic)" }));
        Assert.Equal(30, p30.GetProperty("progressPercent").GetInt32());
        var (early, eb, _) = await w.Api.Post($"{A}/jobs/{Id(p30)}/progress", new { version = Version(p30), percent = 50, workDate = DaysAgo(4), note = "Older date" });
        Assert.Equal((HttpStatusCode)422, early);
        Assert.Equal("validation_failed", HttpApi.Code(eb));
        var (noLine, nb, _) = await w.Api.Post($"{A}/jobs/{Id(p30)}/progress", new { version = Version(p30), percent = 100, workDate = Today, note = "Done" });
        Assert.Equal((HttpStatusCode)422, noLine);
        Assert.Equal("lines_required", HttpApi.Code(nb));
        var done = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(p30)}/progress", new { version = Version(p30), percent = 100, workDate = Today, note = "Fitted and tested (synthetic)", lines = new[] { Line(pos.Id, Today) } }));
        Assert.Equal("completed", done.GetProperty("workStatus").GetString());
        var events = done.GetProperty("progress").EnumerateArray().Select(e => (e.GetProperty("kind").GetString(), e.GetProperty("percent").ValueKind == JsonValueKind.Null ? (int?)null : e.GetProperty("percent").GetInt32())).ToList();
        Assert.Equal(new (string?, int?)[] { ("created", null), ("progressUpdated", 40), ("progressUpdated", 30), ("completed", 100) }, events);
        var (after, ab, _) = await w.Api.Post($"{A}/jobs/{Id(done)}/progress", new { version = Version(done), percent = 10, workDate = Today, note = "x" });
        Assert.Equal(HttpStatusCode.Conflict, after);
        Assert.Equal("job_not_editable", HttpApi.Code(ab));

        // Admin correction of completion fields keeps the prior values in the correction record.
        var corrected = await w.Api.Ok(w.Api.Post($"{A}/jobs/{Id(done)}/corrections", new { version = Version(done), reason = "Note typo (synthetic)", job = new { completionNote = "Fitted, aligned and tested (synthetic)" } }, asUser: admin));
        var item = corrected.GetProperty("correction").GetProperty("items")[0];
        Assert.Equal("Fitted and tested (synthetic)", item.GetProperty("before").GetProperty("completionNote").GetString());
        Assert.Equal("Fitted, aligned and tested (synthetic)", corrected.GetProperty("job").GetProperty("completion").GetProperty("completionNote").GetString());
        // The display switch changes no work field and is recorded.
        var hidden = await w.Api.Ok(w.Api.Put($"{A}/jobs/{Id(done)}/display", new { version = Version(corrected.GetProperty("job")), showOnDashboard = false, reason = "Hide finished project (synthetic)" }));
        Assert.False(hidden.GetProperty("showOnDashboard").GetBoolean());
        Assert.Equal("completed", hidden.GetProperty("workStatus").GetString());
    }
}
