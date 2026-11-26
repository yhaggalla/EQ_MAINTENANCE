using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P08B;

public sealed class FacMasterTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    [Fact]
    public async Task Opening_date_extensions_and_recurring_to_one_time_wait_for_the_fac_head()
    {
        var fac = await Fac.StartAsync(db);
        using var host = fac.Factory;
        await fac.EnsureListsAsync();
        var access = await fac.Api.Ok(fac.Api.Get($"{Fac.A}/admin/access"));
        await fac.Api.Ok(fac.Api.Put($"{Fac.A}/admin/access", new { version = access.GetProperty("version").GetInt64(),
            changes = new[] { new { roleCode = EqRoles.FacTeam, featureKey = EqFeatures.FacMasterListManage, isOn = true } }, reason = "Synthetic master-list rights" }));
        await fac.Api.Ok(fac.Api.Put($"{Fac.A}/admin/access/hierarchy/{fac.Team2.Binding}", new { section = "FAC", level = "sectionHead", version = 0, reason = "Synthetic head" }));

        var job = await fac.CreateJobAsync("monthly", lastDoneOn: "2026-10-01");
        var id = Fac.Id(job);
        var path = $"{Fac.A}/fac/jobs/{id}";
        object Edit(JsonElement current, string opening, string kind) => new
        {
            version = Fac.Version(current), disciplineCode = "civil", typeCode = "inspection", name = "FAC master approval", frequencyCode = "monthly",
            quantity = 1, kind, lastDoneOn = opening,
        };
        async Task ApproveAsync(object edit)
        {
            var result = await fac.Api.SendAsync(HttpMethod.Put, path, edit, asUser: fac.Team, approvalReason: "Synthetic schedule change");
            Assert.Equal(HttpStatusCode.Accepted, result.Status);
            Assert.Equal("recurring", (await fac.JobAsync(id)).GetProperty("kind").GetString());
            Assert.Equal(Fac.Due(job), Fac.Due(await fac.JobAsync(id)));
            var approval = result.Body.GetProperty("approvalId").GetGuid();
            await fac.Api.Ok(fac.Api.Post($"{Fac.A}/approvals/{approval}/approve", new { }, asUser: fac.Team2));
        }

        Assert.Equal("2026-11-01", Fac.Due(job));
        await ApproveAsync(Edit(job, "2026-10-16", "recurring"));
        job = await fac.JobAsync(id);
        Assert.Equal("2026-11-16", Fac.Due(job));
        await ApproveAsync(Edit(job, "2026-10-16", "oneTime"));
        var converted = await fac.JobAsync(id);
        Assert.Equal("oneTime", converted.GetProperty("kind").GetString());
        Assert.Null(Fac.Due(converted));
    }

    [Fact]
    public async Task Master_edits_respect_progress_and_deactivation_keeps_all_history()
    {
        var f = await Fac.StartAsync(db); await f.EnsureListsAsync();
        var job = await f.CreateJobAsync("monthly", quantity: 4, lastDoneOn: "2026-10-01");
        var first = await f.ProgressAsync(job, 3, "2026-11-22"); job = first.Body.GetProperty("job");
        object Edit(int qty, string frequency, string kind = "recurring", string? opening = "2026-10-01") => new
        {
            version = Fac.Version(job), disciplineCode = "civil", typeCode = "inspection", name = "Master edited job", frequencyCode = frequency,
            quantity = qty, kind, picProfileId = (Guid?)null, picName = (string?)null, mode = (string?)null, lastDoneOn = opening, remarks = "Retain history",
        };
        var below = await f.Api.Put($"{Fac.A}/fac/jobs/{Fac.Id(job)}", Edit(2, "monthly"));
        Assert.Equal("quantity_below_progress", P06.Api.Code(below.Body));
        var changed = await f.Api.SendAsync(HttpMethod.Put, $"{Fac.A}/fac/jobs/{Fac.Id(job)}", Edit(4, "quarterly"), approvalReason: "Revise recurrence");
        Assert.Equal(HttpStatusCode.OK, changed.Status); job = changed.Body;
        Assert.Equal("2026-11-01", Fac.Due(job)); // current cycle with progress keeps its due
        var kind = await f.Api.Put($"{Fac.A}/fac/jobs/{Fac.Id(job)}", Edit(4, "quarterly", "continuous"));
        Assert.Equal("job_has_progress", P06.Api.Code(kind.Body));
        job = await f.DoneAsync(job, "2026-11-22"); Assert.Equal("2027-02-22", Fac.Due(job));
        var date = await f.Api.Put($"{Fac.A}/fac/jobs/{Fac.Id(job)}", Edit(4, "quarterly", opening: "2026-10-02"));
        Assert.Equal("job_has_progress", P06.Api.Code(date.Body));
        var off = await f.Api.Post($"{Fac.A}/fac/jobs/{Fac.Id(job)}/deactivate", new { version = Fac.Version(job), reason = "Temporarily out of scope" });
        Assert.Equal(HttpStatusCode.OK, off.Status); job = off.Body;
        Assert.Equal("deactivated", job.GetProperty("state").GetString());
        Assert.Equal("job_not_active", P06.Api.Code((await f.ProgressAsync(job, 1, "2026-11-22")).Body));
        var on = await f.Api.Post($"{Fac.A}/fac/jobs/{Fac.Id(job)}/reactivate", new { version = Fac.Version(job), reason = "Back in scope" });
        Assert.Equal(HttpStatusCode.OK, on.Status);
        var detail = await f.DetailAsync(Fac.Id(job));
        Assert.Equal(2, detail.GetProperty("timeline").EnumerateArray().Count(t => t.GetProperty("entry").GetString() == "update"));
        Assert.Single(detail.GetProperty("previousCycles").EnumerateArray());
    }

    [Fact]
    public async Task Frequency_and_settings_maintenance_is_versioned_and_new_cycles_take_new_interval()
    {
        var f = await Fac.StartAsync(db); await f.EnsureListsAsync();
        await f.Api.Ok(f.Api.Post($"{Fac.A}/admin/fac/frequencies", new { code = "master-test-monthly", name = "Monthly test", kind = "interval", intervalMonths = 1, cycleBasis = "rolling" }));
        var job = await f.CreateJobAsync("master-test-monthly", lastDoneOn: "2026-10-01");
        var lists = await f.Api.Ok(f.Api.Get($"{Fac.A}/admin/fac/frequencies"));
        var monthly = lists.GetProperty("frequencies").EnumerateArray().Single(x => x.GetProperty("code").GetString() == "master-test-monthly");
        var request = new { version = monthly.GetProperty("version").GetString(), name = "Two calendar months", intervalMonths = 2 };
        Assert.Equal(HttpStatusCode.OK, (await f.Api.Put($"{Fac.A}/admin/fac/frequencies/{Fac.Id(monthly)}", request)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await f.Api.Put($"{Fac.A}/admin/fac/frequencies/{Fac.Id(monthly)}", request with { name = "Stale edit" })).Status);
        Assert.Equal("2026-11-01", Fac.Due(await f.JobAsync(Fac.Id(job))));
        job = await f.DoneAsync(job, "2026-11-22"); Assert.Equal("2027-01-22", Fac.Due(job));
        var settings = await f.Api.Ok(f.Api.Get($"{Fac.A}/admin/fac/settings"));
        var update = new { version = settings.GetProperty("version").ValueKind == JsonValueKind.Null ? null : settings.GetProperty("version").GetString(), dueSoonDays = 9, dashboardRefreshSeconds = 60, dashboardScrollPixelsPerSecond = 20 };
        var saved = await f.Api.Ok(f.Api.Put($"{Fac.A}/admin/fac/settings", update));
        var next = update with { version = saved.GetProperty("version").GetString(), dueSoonDays = 10 };
        Assert.Equal(HttpStatusCode.OK, (await f.Api.Put($"{Fac.A}/admin/fac/settings", next)).Status);
        Assert.Equal(HttpStatusCode.Conflict, (await f.Api.Put($"{Fac.A}/admin/fac/settings", next with { dueSoonDays = 11 })).Status);
    }
}
