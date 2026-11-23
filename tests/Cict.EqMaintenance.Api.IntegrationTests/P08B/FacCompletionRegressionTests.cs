using System.Net;
using System.Text.Json;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

public sealed class FacCompletionRegressionTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    [Fact]
    public async Task Interval_completion_correction_can_keep_an_explicit_verified_completion_date()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync("monthly", quantity: 2);
        var progress = await f.ProgressAsync(job, 1, "2026-11-20");
        Assert.Equal(HttpStatusCode.Created, progress.Status);
        var cycle = progress.Body.GetProperty("job").GetProperty("currentCycle");
        var updateId = progress.Body.GetProperty("update").GetProperty("id").GetGuid();
        var response = await f.Api.Post($"{Fac.A}/admin/fac/cycles/{cycle.GetProperty("id").GetGuid()}/corrections", new
        {
            version = cycle.GetProperty("version").GetString(), reason = "Verified the completion date",
            cycle = new { complete = true, completedOn = "2026-11-21" }, updates = new[] { new { updateId, quantity = 2 } },
        });
        Assert.Equal(HttpStatusCode.OK, response.Status);
        var correctedJob = response.Body.GetProperty("job");
        Assert.Equal("2026-11-21", correctedJob.GetProperty("lastDoneOn").GetString());
        Assert.Equal("2026-12-21", Fac.Due(correctedJob));
        var detail = await f.DetailAsync(Fac.Id(job));
        Assert.Equal("2026-11-21", detail.GetProperty("previousCycles")[0].GetProperty("completedOn").GetString());
        Assert.Contains(detail.GetProperty("timeline").EnumerateArray(),
            t => t.GetProperty("entry").GetString() == "update" && t.GetProperty("workDate").GetString() == "2026-11-20");
    }

    [Theory]
    [InlineData("daily", "2026-11-21", "2026-11-22")]
    [InlineData("weekly", "2026-11-15", "2026-11-21")]
    public async Task Correction_refuses_cross_period_dates_atomically_and_keeps_audited_within_period_changes(
        string frequency, string outside, string inside)
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync(frequency, quantity: 2);
        job = await f.DoneAsync(job, "2026-11-22");
        var jobId = Fac.Id(job);
        var detail = await f.DetailAsync(jobId);
        var cycle = detail.GetProperty("job").GetProperty("currentCycle");
        var cycleId = cycle.GetProperty("id").GetGuid();
        var version = cycle.GetProperty("version").GetString();
        var updateId = detail.GetProperty("timeline").EnumerateArray().Single(t => t.GetProperty("entry").GetString() == "update").GetProperty("id").GetGuid();
        var endpoint = $"{Fac.A}/admin/fac/cycles/{cycleId}/corrections";
        var key = Guid.NewGuid();

        var movedWork = await f.Api.Post(endpoint, new { version, reason = "Wrong period", updates = new[] { new { updateId, quantity = 1, workDate = outside } } }, key);
        var movedCompletion = await f.Api.Post(endpoint, new { version, reason = "Wrong completion date", cycle = new { completedOn = outside } }, key);
        Assert.All(new[] { movedWork, movedCompletion }, r =>
            Assert.Equal((HttpStatusCode.UnprocessableEntity, "date_outside_cycle"), (r.Status, P06.Api.Code(r.Body))));
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCorrection WHERE FacCycleId = '{cycleId}'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacProgressUpdate WHERE Id = '{updateId}' AND Quantity = 2 AND WorkDate = '20261122'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE Id = '{cycleId}' AND CompletedOn = '20261122' AND CompletedQuantity = 2"));

        var valid = new { version, reason = "Verified same period", updates = new[] { new { updateId, workDate = inside } } };
        var responses = await Task.WhenAll(f.Api.Post(endpoint, valid, key), f.Api.Post(endpoint, valid, key));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.Status));
        Assert.Single(responses, r => r.Raw.Headers.Contains("Idempotent-Replayed"));
        Assert.Single(responses.Select(r => r.Body.GetProperty("correctionId").GetGuid()).Distinct());
        Assert.Contains(responses[0].Body.GetProperty("items").EnumerateArray(),
            i => i.GetProperty("field").GetString() == "workDate" && i.GetProperty("before").GetString() == "2026-11-22"
                && i.GetProperty("after").GetString() == inside);
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCorrection WHERE FacCycleId = '{cycleId}'"));
        Assert.Equal(inside, (await f.DetailAsync(jobId)).GetProperty("job").GetProperty("lastDoneOn").GetString());
        var stale = await f.Api.Post(endpoint, new { version, reason = "Stale editor", cycle = new { completedOn = inside } });
        Assert.Equal(HttpStatusCode.Conflict, stale.Status);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Running_hours_completion_validates_the_latest_work_date_before_persisting_any_changes(bool adminCorrection)
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        db.SetColombo(2026, 11, 22);
        var job = await f.CreateJobAsync("running-hours", quantity: 3);
        var first = await f.ProgressAsync(job, 1, "2026-11-22");
        Assert.Equal(HttpStatusCode.Created, first.Status);
        var second = await f.ProgressAsync(first.Body.GetProperty("job"), 1, "2026-11-21");
        Assert.Equal(HttpStatusCode.Created, second.Status);
        job = second.Body.GetProperty("job");
        var cycle = job.GetProperty("currentCycle");
        var cycleId = cycle.GetProperty("id").GetGuid();
        var updateId = second.Body.GetProperty("update").GetProperty("id").GetGuid();
        var key = Guid.NewGuid();
        var jobId = Fac.Id(job);
        var version = cycle.GetProperty("version").GetString();
        Task<(HttpStatusCode Status, System.Text.Json.JsonElement Body, HttpResponseMessage Raw)> Complete(string? due) => adminCorrection
            ? f.Api.Post($"{Fac.A}/admin/fac/cycles/{cycleId}/corrections", new
            {
                version, reason = "Verified actual count", cycle = new { complete = true, nextDueOn = due },
                updates = new[] { new { updateId, quantity = 2 } },
            }, key)
            : f.ProgressAsync(job, null, "2026-11-21", allDone: true, confirm: true, nextDueOn: due, key: key);

        foreach (var due in new[] { null, "2026-11-21", "2026-11-22" })
        {
            var rejected = await Complete(due);
            Assert.Equal((HttpStatusCode.UnprocessableEntity, "next_due_required"), (rejected.Status, P06.Api.Code(rejected.Body)));
        }
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCorrection WHERE FacCycleId = '{cycleId}'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE FacJobId = '{jobId}'"));
        Assert.Equal(2, await db.ScalarAsync($"SELECT SUM(Quantity) FROM eq.FacProgressUpdate WHERE FacCycleId = '{cycleId}'"));

        var results = await Task.WhenAll(Complete("2026-11-23"), Complete("2026-11-23"));
        Assert.All(results, r => Assert.Equal(adminCorrection ? HttpStatusCode.OK : HttpStatusCode.Created, r.Status));
        Assert.Single(results, r => r.Raw.Headers.Contains("Idempotent-Replayed"));
        var persisted = await f.DetailAsync(jobId);
        Assert.Equal("2026-11-22", persisted.GetProperty("previousCycles")[0].GetProperty("completedOn").GetString());
        Assert.Equal("2026-11-23", Fac.Due(persisted.GetProperty("job")));
        Assert.Equal("enteredAtCompletion", persisted.GetProperty("job").GetProperty("currentCycle").GetProperty("dueBasis").GetString());
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE FacJobId = '{jobId}'"));
        Assert.Equal(adminCorrection ? 1 : 0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCorrection WHERE FacCycleId = '{cycleId}'"));
    }

    [Fact]
    public async Task Next_cycle_has_its_own_progress_and_master_edit_preserves_opening_date()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        var job = await f.CreateJobAsync("monthly", quantity: 3, lastDoneOn: "2026-10-01");
        job = await f.DoneAsync(job, "2026-11-22");
        var cycle = job.GetProperty("currentCycle");
        Assert.Equal("completed", job.GetProperty("status").GetString());
        Assert.Equal(3, cycle.GetProperty("completedQuantity").GetInt32()); // display of previous completion
        Assert.Equal(0, cycle.GetProperty("progressQuantity").GetInt32()); // next cycle's form
        Assert.Equal(3, cycle.GetProperty("progressTargetQuantity").GetInt32());
        Assert.False(job.GetProperty("canEditLastDoneOn").GetBoolean());
        var edit = await f.Api.Put($"{Fac.A}/fac/jobs/{Fac.Id(job)}", new
        {
            version = Fac.Version(job), disciplineCode = "civil", typeCode = "inspection", frequencyCode = "monthly", name = "Edited after completion",
            quantity = 3, kind = "recurring", picProfileId = (Guid?)null, picName = (string?)null, mode = (string?)null,
            lastDoneOn = job.GetProperty("openingLastDoneOn").GetString(), remarks = "Preserve opening date",
        });
        Assert.Equal(HttpStatusCode.OK, edit.Status);
        Assert.Equal("2026-11-22", edit.Body.GetProperty("lastDoneOn").GetString());
        Assert.Equal("2026-12-22", Fac.Due(edit.Body));
        var next = await f.ProgressAsync(edit.Body, 1, "2026-11-22");
        Assert.Equal(HttpStatusCode.Created, next.Status);
        Assert.Equal(1, next.Body.GetProperty("job").GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
    }

    [Fact]
    public async Task Previous_period_back_entry_does_not_move_last_done_backwards()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        var job = await f.CreateJobAsync("daily");
        job = await f.DoneAsync(job, "2026-11-22");
        var previous = await f.Api.Post($"{Fac.A}/fac/jobs/{Fac.Id(job)}/progress", new
        {
            cycleId = (Guid?)null, cycleVersion = (string?)null, periodStart = "2026-11-21", quantity = (int?)null, allDone = true,
            workDate = "2026-11-21", note = "Previous day", photoUploadIds = Array.Empty<Guid>(), confirmCompletion = true, nextDueOn = (string?)null,
        }, asUser: f.Team);
        Assert.Equal(HttpStatusCode.Created, previous.Status);
        Assert.Equal("2026-11-22", previous.Body.GetProperty("job").GetProperty("lastDoneOn").GetString());
    }

    [Fact]
    public async Task Admin_can_reduce_a_completed_update_and_reopen_without_losing_history()
    {
        var f = await Fac.StartAsync(db);
        await f.EnsureListsAsync();
        var job = await f.CreateJobAsync("monthly", quantity: 4);
        job = await f.DoneAsync(job, "2026-11-22");
        var detail = await f.DetailAsync(Fac.Id(job));
        var cycle = detail.GetProperty("previousCycles")[0];
        var update = detail.GetProperty("timeline").EnumerateArray().First(t => t.GetProperty("entry").GetString() == "update");
        var corrected = await f.Api.Post($"{Fac.A}/admin/fac/cycles/{cycle.GetProperty("id").GetString()}/corrections", new
        {
            version = cycle.GetProperty("version").GetString(), reason = "Only three units were inspected",
            cycle = new { reopen = true }, updates = new[] { new { updateId = update.GetProperty("id").GetGuid(), quantity = 3 } },
        });
        Assert.True(corrected.Status == HttpStatusCode.OK, corrected.Body.ToString());
        var current = corrected.Body.GetProperty("job");
        Assert.Equal("inProgress", current.GetProperty("status").GetString());
        Assert.Equal(3, current.GetProperty("currentCycle").GetProperty("completedQuantity").GetInt32());
        Assert.Contains(corrected.Body.GetProperty("items").EnumerateArray(), i => i.GetProperty("field").GetString() == "quantity" && i.GetProperty("before").GetInt32() == 4);
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.FacCycle WHERE FacJobId = '{Fac.Id(job)}'"));
        job = await f.DoneAsync(current, "2026-11-22");
        Assert.Equal("2026-12-22", Fac.Due(job));
    }
}
