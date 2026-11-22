using System.Net;
using System.Text.Json;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

public sealed class FacCompletionRegressionTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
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
