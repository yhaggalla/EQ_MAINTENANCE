using System.Net;
using System.Text.Json;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

/// <summary>FAC03-FAC08 (S24, S25): cycles, due dates, progress, completion, undo, correction and hold on a real disposable database.</summary>
public sealed class FacCycleTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    private const string A = Fac.A;

    private static string Code((HttpStatusCode Status, JsonElement Body, HttpResponseMessage Raw) r) => P06.Api.Code(r.Body);

    private async Task<Fac> StartAsync()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        return f;
    }

    [Theory]
    [InlineData("monthly", "2027-01-31", "2027-02-28")]      // 31 January + 1 month
    [InlineData("monthly", "2028-01-31", "2028-02-29")]      // leap year
    [InlineData("annually", "2028-02-29", "2029-02-28")]     // annual from 29 February
    [InlineData("quarterly", "2027-11-30", "2028-02-29")]
    [InlineData("tri-annually", "2027-10-31", "2028-02-29")]
    [InlineData("bi-annually", "2027-08-31", "2028-02-29")]
    [InlineData("2-years", "2026-02-28", "2028-02-28")]
    [InlineData("3-years", "2025-02-28", "2028-02-28")]
    [InlineData("5-years", "2023-02-28", "2028-02-28")]
    public async Task Completing_a_recurring_cycle_sets_last_done_and_the_next_due_date(string frequency, string completedOn, string nextDue)
    {
        var f = await StartAsync();
        db.SetColombo(2028, 3, 1);
        var job = await f.CreateJobAsync(frequency, quantity: 2, name: $"P08B {frequency} job");
        Assert.Null(Fac.Due(job)); // no last done date: no due date until the first completion (FAC04)
        Assert.Equal("No due date until first completion or an Admin-entered date.", job.GetProperty("currentCycle").GetProperty("noDueReason").GetString());
        var after = await f.DoneAsync(job, completedOn);
        Assert.Equal(completedOn, after.GetProperty("lastDoneOn").GetString());
        Assert.Equal(nextDue, Fac.Due(after));
        Assert.Equal("lastDonePlusInterval", after.GetProperty("currentCycle").GetProperty("dueBasis").GetString());
        Assert.Equal(2, after.GetProperty("currentCycle").GetProperty("sequence").GetInt32());
        var detail = await f.DetailAsync(Fac.Id(after));
        var previous = detail.GetProperty("previousCycles").EnumerateArray().Single();
        Assert.Equal(completedOn, previous.GetProperty("completedOn").GetString());
        Assert.Equal("noDueDate", previous.GetProperty("onTime").GetString());
    }

    [Fact]
    public async Task Colombo_midnight_decides_the_business_date()
    {
        var f = await StartAsync();
        var job = await f.CreateJobAsync("monthly", name: "P08B midnight job");
        // 2027-01-31 18:29 UTC = 23:59 Colombo on 31 January: 1 February is still in the future.
        db.Clock.Set(new DateTime(2027, 1, 31, 18, 29, 0, DateTimeKind.Utc));
        var future = await f.ProgressAsync(job, null, "2027-02-01", allDone: true, confirm: true);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "date_in_future"), (future.Status, Code(future)));
        var done = await f.DoneAsync(job, "2027-01-31");
        Assert.Equal("2027-02-28", Fac.Due(done));
        // 18:30 UTC = 00:00 Colombo on 1 February: the same date is now today.
        db.Clock.Set(new DateTime(2027, 1, 31, 18, 30, 0, DateTimeKind.Utc));
        var next = await f.DoneAsync(done, "2027-02-01");
        Assert.Equal("2027-03-01", Fac.Due(next));
        // A daily job's Done today belongs to the Colombo date of the tap.
        var daily = await f.CreateJobAsync("daily", name: "P08B daily midnight job");
        Assert.Equal("2027-02-01", daily.GetProperty("currentCycle").GetProperty("periodStart").GetString());
    }

    [Fact]
    public async Task Running_hours_as_required_one_time_and_continuous_jobs()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22);
        // Running hours: completion asks for the next due date, which must follow the completion date.
        var rh = await f.CreateJobAsync("running-hours", name: "P08B chiller oil (running hours)");
        Assert.Equal("Running hours: the next due date is entered at completion.", rh.GetProperty("currentCycle").GetProperty("noDueReason").GetString());
        var missing = await f.ProgressAsync(rh, null, "2026-11-20", allDone: true, confirm: true);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "next_due_required"), (missing.Status, Code(missing)));
        var bad = await f.ProgressAsync(rh, null, "2026-11-20", allDone: true, confirm: true, nextDueOn: "2026-11-20");
        Assert.Equal("next_due_required", Code(bad));
        var rhDone = await f.DoneAsync(rh, "2026-11-20", nextDueOn: "2027-03-15");
        Assert.Equal("2027-03-15", Fac.Due(rhDone));
        Assert.Equal("enteredAtCompletion", rhDone.GetProperty("currentCycle").GetProperty("dueBasis").GetString());

        // As required: the next cycle opens without a due date.
        var ar = await f.CreateJobAsync("as-required", name: "P08B as required");
        var arDone = await f.DoneAsync(ar, "2026-11-21");
        Assert.Null(Fac.Due(arDone));
        Assert.Equal("As required: no due date.", arDone.GetProperty("currentCycle").GetProperty("noDueReason").GetString());
        Assert.Equal("active", arDone.GetProperty("state").GetString());

        // One-time closes on completion.
        var once = await f.CreateJobAsync("as-required", quantity: 3, kind: "oneTime", name: "P08B one-time");
        var onceDone = await f.DoneAsync(once, "2026-11-22");
        Assert.Equal("closed", onceDone.GetProperty("state").GetString());
        Assert.Equal("completed", onceDone.GetProperty("status").GetString());
        var closed = await f.ProgressAsync(onceDone, 1, "2026-11-22");
        Assert.Equal((HttpStatusCode.Conflict, "job_not_active"), (closed.Status, Code(closed)));

        // Continuous: no due date even with a last done date; tracked by quantity until marked completed.
        var cont = await f.CreateJobAsync("annually", quantity: 4, kind: "continuous", lastDoneOn: "2026-01-10", name: "P08B continuous");
        Assert.Null(Fac.Due(cont));
        Assert.StartsWith("Continuous job", cont.GetProperty("currentCycle").GetProperty("noDueReason").GetString());
        var (s1, b1, _) = await f.ProgressAsync(cont, 2, "2026-11-22");
        Assert.Equal(HttpStatusCode.Created, s1);
        var contDone = await f.DoneAsync(b1.GetProperty("job"), "2026-11-22");
        Assert.Equal("closed", contDone.GetProperty("state").GetString());

        // A daily/weekly frequency is refused for a non-recurring job.
        var mismatch = await f.Api.Post($"{A}/fac/jobs", new { disciplineCode = "civil", typeCode = "service", name = "P08B mismatch", frequencyCode = "daily", quantity = 1, kind = "oneTime" });
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "kind_frequency_mismatch"), (mismatch.Status, Code(mismatch)));
    }

    [Fact]
    public async Task Done_today_and_done_this_week_complete_the_current_period_once()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 20, 9); // Friday
        var daily = await f.CreateJobAsync("daily", quantity: 3, name: "P08B daily checks");
        Assert.Equal("doneToday", daily.GetProperty("doneAction").GetString());
        Assert.Contains("dueSoon", daily.GetProperty("flags").EnumerateArray().Select(x => x.GetString()));
        var body = new { periodStart = "2026-11-20", cycleVersion = (string?)null, note = "All three checked", photoUploadIds = Array.Empty<Guid>() };
        var key = Guid.NewGuid();
        var first = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-today", body, key, f.Team);
        Assert.True(first.Status == HttpStatusCode.Created, first.Body.ToString());
        Assert.Equal("completed", first.Body.GetProperty("job").GetProperty("status").GetString());
        Assert.Equal(3, first.Body.GetProperty("update").GetProperty("quantity").GetInt32());
        // Same key: replayed; a second tap (new key): refused, nothing counted twice.
        var replay = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-today", body, key, f.Team);
        Assert.Equal("true", replay.Raw.Headers.GetValues("Idempotent-Replayed").Single());
        var again = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-today", body, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Conflict, "cycle_already_completed"), (again.Status, Code(again)));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacProgressUpdate WHERE FacJobId = '{Fac.Id(daily)}' AND State = 'active'"));
        // Done this week on a daily job is refused; the next day is a new pending period.
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-this-week", body, asUser: f.Team)).Status);
        db.SetColombo(2026, 11, 21, 9);
        var nextDay = await f.JobAsync(Fac.Id(daily));
        Assert.Equal("pending", nextDay.GetProperty("status").GetString());
        Assert.Equal("2026-11-21", nextDay.GetProperty("currentCycle").GetProperty("periodStart").GetString());
        // A stale period (the client still shows yesterday) gets a useful conflict.
        var stale = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-today", body, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Conflict, "version_conflict"), (stale.Status, Code(stale)));

        var weekly = await f.CreateJobAsync("weekly", name: "P08B weekly checks");
        Assert.Equal("2026-11-16", weekly.GetProperty("currentCycle").GetProperty("periodStart").GetString());
        Assert.Equal("2026-11-22", weekly.GetProperty("currentCycle").GetProperty("dueOn").GetString());
        var w = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(weekly)}/done-this-week", new { periodStart = "2026-11-16", cycleVersion = (string?)null, note = (string?)null, photoUploadIds = Array.Empty<Guid>() }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Created, w.Status);
        var w2 = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(weekly)}/done-this-week", new { periodStart = "2026-11-16", cycleVersion = (string?)null, note = (string?)null, photoUploadIds = Array.Empty<Guid>() }, asUser: f.Team);
        Assert.Equal("cycle_already_completed", Code(w2));
        db.SetColombo(2026, 11, 23, 9); // Monday: a new week
        Assert.Equal("pending", (await f.JobAsync(Fac.Id(weekly))).GetProperty("status").GetString());
    }

    [Fact]
    public async Task Partial_and_full_progress_over_quantity_confirmation_and_future_date()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync("annually", quantity: 5, lastDoneOn: "2025-11-28", name: "P08B panel boards");
        Assert.Equal("2026-11-28", Fac.Due(job)); // 6 days ahead: due soon
        Assert.Contains("dueSoon", job.GetProperty("flags").EnumerateArray().Select(x => x.GetString()));
        var (s, b, _) = await f.ProgressAsync(job, 3, "2026-11-21", note: "Three boards done");
        Assert.Equal(HttpStatusCode.Created, s);
        job = b.GetProperty("job");
        Assert.Equal("inProgress", job.GetProperty("status").GetString());
        Assert.Equal(3, job.GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        Assert.Equal(60, job.GetProperty("currentCycle").GetProperty("percent").GetInt32());
        var over = await f.ProgressAsync(job, 3, "2026-11-22");
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "quantity_exceeds_remaining"), (over.Status, Code(over)));
        var zero = await f.ProgressAsync(job, 0, "2026-11-22");
        Assert.Equal("quantity_invalid", Code(zero));
        var future = await f.ProgressAsync(job, 1, "2026-11-23");
        Assert.Equal("date_in_future", Code(future));
        var before = await f.ProgressAsync(job, 1, "2025-11-27");
        Assert.Equal("date_before_previous_completion", Code(before));
        var noConfirm = await f.ProgressAsync(job, 2, "2026-11-22");
        Assert.Equal((HttpStatusCode.Conflict, "completion_confirmation_required"), (noConfirm.Status, Code(noConfirm)));
        var done = await f.ProgressAsync(job, 2, "2026-11-22", confirm: true);
        Assert.Equal(HttpStatusCode.Created, done.Status);
        var completed = done.Body.GetProperty("job");
        Assert.Equal("2027-11-22", Fac.Due(completed)); // next due from the recorded completion date
        Assert.Equal("completed", completed.GetProperty("status").GetString()); // next cycle not yet due soon
        Assert.Equal(5, completed.GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32()); // the cycle just completed
        var previous = (await f.DetailAsync(Fac.Id(completed))).GetProperty("previousCycles")[0];
        Assert.Equal("onTime", previous.GetProperty("onTime").GetString());
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE FacJobId = '{Fac.Id(job)}' AND CompletedQuantity > TargetQuantity") + 1);
    }

    [Fact]
    public async Task Double_submit_and_two_users_on_one_cycle()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync("quarterly", quantity: 10, name: "P08B bollards");
        var key = Guid.NewGuid();
        // Double submit: the same key twice at once -> one update, the other replays.
        var both = await Task.WhenAll(f.ProgressAsync(job, 4, "2026-11-22", key: key), f.ProgressAsync(job, 4, "2026-11-22", key: key));
        Assert.All(both, r => Assert.Equal(HttpStatusCode.Created, r.Status));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacProgressUpdate WHERE FacJobId = '{Fac.Id(job)}'"));
        var current = await f.JobAsync(Fac.Id(job));
        Assert.Equal(4, current.GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        // Two users with the same cycle version: one succeeds, the other gets version_conflict with the current cycle.
        var race = await Task.WhenAll(f.ProgressAsync(current, 3, "2026-11-22", asUser: f.Team), f.ProgressAsync(current, 3, "2026-11-22", asUser: f.Team2));
        Assert.Single(race, r => r.Status == HttpStatusCode.Created);
        var loser = race.Single(r => r.Status != HttpStatusCode.Created);
        Assert.Equal((HttpStatusCode.Conflict, "version_conflict"), (loser.Status, Code(loser)));
        Assert.Equal(7, loser.Body.GetProperty("current").GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        Assert.Equal(7, (await f.JobAsync(Fac.Id(job))).GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
    }

    [Fact]
    public async Task Same_day_undo_refusals_and_admin_correction_keep_history()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22, 9);
        var job = await f.CreateJobAsync("monthly", quantity: 4, lastDoneOn: "2026-10-30", name: "P08B undo job");
        var first = await f.ProgressAsync(job, 1, "2026-11-22", asUser: f.Team);
        var second = await f.ProgressAsync(first.Body.GetProperty("job"), 1, "2026-11-22", asUser: f.Team2);
        var firstId = first.Body.GetProperty("update").GetProperty("id").GetString();
        var secondId = second.Body.GetProperty("update").GetProperty("id").GetString();
        // Another user's update: 403; the author's older update: not the latest.
        var notAuthor = await f.Api.Post($"{A}/fac/progress-updates/{secondId}/undo", new { reason = (string?)null }, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Forbidden, "not_update_author"), (notAuthor.Status, Code(notAuthor)));
        var older = await f.Api.Post($"{A}/fac/progress-updates/{firstId}/undo", new { reason = (string?)null }, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Conflict, "not_latest_update"), (older.Status, Code(older)));
        // The author's own latest update on the same day: undone, quantity back.
        var undo = await f.Api.Post($"{A}/fac/progress-updates/{secondId}/undo", new { reason = "Counted twice" }, asUser: f.Team2);
        Assert.Equal(HttpStatusCode.Accepted, undo.Status);
        Assert.Equal(2, (await f.JobAsync(Fac.Id(job))).GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        await f.Api.ApproveAsync(undo);
        Assert.Equal(1, (await f.JobAsync(Fac.Id(job))).GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        // Undo of a completing update reopens the cycle and voids the next one.
        var cur = await f.JobAsync(Fac.Id(job));
        var complete = await f.ProgressAsync(cur, null, "2026-11-22", allDone: true, confirm: true, asUser: f.Team);
        Assert.Equal("2026-12-22", Fac.Due(complete.Body.GetProperty("job")));
        var completeId = complete.Body.GetProperty("update").GetProperty("id").GetString();
        // After Colombo midnight the same author cannot undo any more.
        db.SetColombo(2026, 11, 23, 0, 5);
        var late = await f.Api.Post($"{A}/fac/progress-updates/{completeId}/undo", new { reason = (string?)null }, asUser: f.Team);
        Assert.Equal((HttpStatusCode.Conflict, "undo_window_passed"), (late.Status, Code(late)));
        db.SetColombo(2026, 11, 22, 23, 50);
        var undoComplete = await f.Api.Post($"{A}/fac/progress-updates/{completeId}/undo", new { reason = "Completion entered in error" }, asUser: f.Team);
        await f.Api.ApproveAsync(undoComplete);
        var reverted = await f.JobAsync(Fac.Id(job));
        Assert.Equal("inProgress", reverted.GetProperty("status").GetString());
        Assert.Equal("2026-10-30", reverted.GetProperty("lastDoneOn").GetString());
        Assert.Equal("2026-11-30", Fac.Due(reverted));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE FacJobId = '{Fac.Id(job)}' AND WorkState = 'voided' AND VoidedReason = 'undo'"));

        // Admin correction with a reason keeps the previous values; FAC Team cannot correct.
        var complete2 = await f.ProgressAsync(reverted, null, "2026-11-22", allDone: true, confirm: true, asUser: f.Team);
        var detail = await f.DetailAsync(Fac.Id(job));
        var cycle = detail.GetProperty("previousCycles")[0];
        var cycleId = cycle.GetProperty("id").GetString();
        var update = detail.GetProperty("timeline").EnumerateArray().First(t => t.GetProperty("entry").GetString() == "update" && t.GetProperty("state").GetString() == "active" && t.GetProperty("completesCycle").GetBoolean());
        var body = new { version = cycle.GetProperty("version").GetString(), reason = (string?)null, cycle = new { completedOn = "2026-11-20", targetQuantity = (int?)null, dueOn = (string?)null, reopen = (bool?)null, complete = (bool?)null }, updates = new[] { new { updateId = update.GetProperty("id").GetGuid(), quantity = (int?)null, workDate = "2026-11-20", @void = (bool?)null } } };
        var noReason = await f.Api.Post($"{A}/admin/fac/cycles/{cycleId}/corrections", body);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "reason_required"), (noReason.Status, Code(noReason)));
        var team = await f.Api.Post($"{A}/admin/fac/cycles/{cycleId}/corrections", body with { reason = "Work was on 20 November" }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Forbidden, team.Status);
        var corrected = await f.Api.Post($"{A}/admin/fac/cycles/{cycleId}/corrections", body with { reason = "Work was on 20 November" });
        Assert.True(corrected.Status == HttpStatusCode.OK, corrected.Body.ToString());
        var items = corrected.Body.GetProperty("items").EnumerateArray().ToList();
        Assert.Contains(items, i => i.GetProperty("field").GetString() == "completedOn" && i.GetProperty("before").GetString() == "2026-11-22" && i.GetProperty("after").GetString() == "2026-11-20");
        Assert.Contains(items, i => i.GetProperty("field").GetString() == "workDate" && i.GetProperty("before").GetString() == "2026-11-22");
        var job2 = corrected.Body.GetProperty("job");
        Assert.Equal("2026-11-20", job2.GetProperty("lastDoneOn").GetString());
        Assert.Equal("2026-12-20", Fac.Due(job2)); // the following cycle's due date follows the corrected completion date
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCorrection WHERE FacCycleId = '{cycleId}' AND Reason = 'Work was on 20 November'"));
        var timeline = (await f.DetailAsync(Fac.Id(job))).GetProperty("timeline").EnumerateArray().ToList();
        Assert.Contains(timeline, t => t.GetProperty("entry").GetString() == "correction");
        Assert.Contains(timeline, t => t.GetProperty("entry").GetString() == "update" && t.GetProperty("state").GetString() == "undone");
        _ = complete2;
    }

    [Fact]
    public async Task Hold_needs_a_reason_blocks_progress_and_release_returns_the_previous_status()
    {
        var f = await StartAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync("monthly", quantity: 6, lastDoneOn: "2026-10-01", name: "P08B hold job");
        var p = await f.ProgressAsync(job, 2, "2026-11-22");
        job = p.Body.GetProperty("job");
        Assert.Contains("overdue", job.GetProperty("flags").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal(21, job.GetProperty("currentCycle").GetProperty("daysOverdue").GetInt32());
        var noReason = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/hold", new { version = Fac.Version(job), reason = " " }, asUser: f.Team);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "reason_required"), (noReason.Status, Code(noReason)));
        var held = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/hold", new { version = Fac.Version(job), reason = "Area not released by OPS" }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.OK, held.Status);
        Assert.Equal("onHold", held.Body.GetProperty("status").GetString());
        Assert.Equal("Area not released by OPS", held.Body.GetProperty("holdReason").GetString());
        Assert.Contains("overdue", held.Body.GetProperty("flags").EnumerateArray().Select(x => x.GetString())); // flags stay computed
        var blocked = await f.ProgressAsync(held.Body, 1, "2026-11-22");
        Assert.Equal((HttpStatusCode.Conflict, "job_on_hold"), (blocked.Status, Code(blocked)));
        var list = await f.Api.Ok(f.Api.Get($"{A}/fac/jobs?status=onHold&q=P08B%20hold%20job", f.Team));
        Assert.Equal(1, list.GetProperty("total").GetInt32());
        var released = await f.Api.Post($"{A}/fac/jobs/{Fac.Id(job)}/release", new { version = Fac.Version(held.Body) }, asUser: f.Team);
        Assert.Equal("inProgress", released.Body.GetProperty("status").GetString());
        // Admin due date for a job; reason required.
        var due = await f.Api.Post($"{A}/admin/fac/jobs/{Fac.Id(job)}/due-date", new { version = Fac.Version(released.Body), dueOn = "2026-12-15", reason = "Agreed with OPS" });
        Assert.Equal("2026-12-15", Fac.Due(due.Body));
        Assert.Equal("adminEntered", due.Body.GetProperty("currentCycle").GetProperty("dueBasis").GetString());
    }
}
