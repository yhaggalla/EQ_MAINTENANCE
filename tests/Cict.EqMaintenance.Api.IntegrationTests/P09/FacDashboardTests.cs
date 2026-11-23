using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P08B;
using Cict.EqMaintenance.Domain.Access;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P09;

public sealed class FacDashboardTests(P08BDatabase db) : IClassFixture<P08BDatabase>
{
    private const string A = Fac.A;
    private async Task<Fac> Start() { db.RequireDb(); var f = await Fac.StartAsync(db); await f.EnsureListsAsync(); return f; }
    private static IEnumerable<JsonElement> Rows(JsonElement d) => d.GetProperty("lanes").EnumerateArray().SelectMany(l => l.GetProperty("rows").EnumerateArray());

    [Fact]
    public async Task Dashboard_KPIs_reconcile_with_jobs_focus_narrows_only_lanes_and_order_is_preserved()
    {
        var f = await Start(); using var factory = f.Factory;
        foreach (var (name, frequency, date) in new[] { ("overdue", "monthly", "2026-09-01"), ("pending", "as-required", (string?)null), ("due", "monthly", "2026-10-25"), ("held", "monthly", (string?)null), ("progress", "monthly", (string?)null), ("complete", "monthly", (string?)null) })
        {
            var j = await f.CreateJobAsync(frequency, quantity: 2, lastDoneOn: date, name: "P09 reconciliation " + name, discipline: "electrical");
            var id = Fac.Id(j);
            if (name == "held") await f.Api.Ok(f.Api.Post($"{A}/fac/jobs/{id}/hold", new { version = Fac.Version(j), reason = "Synthetic hold" }));
            if (name is "progress" or "complete") await f.Api.Ok(f.ProgressAsync(j, name == "complete" ? 2 : 1, "2026-11-22", confirm: name == "complete"));
        }
        var board = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20reconciliation&discipline=electrical"));
        var list = await f.Api.Ok(f.Api.Get(A + "/fac/jobs?view=all&state=active&display=shown&q=P09%20reconciliation&discipline=electrical"));
        var k = board.GetProperty("kpis"); var totals = list.GetProperty("totals");
        Assert.Equal(list.GetProperty("total").GetInt32(), k.GetProperty("totalActive").GetInt32());
        foreach (var key in new[] { "inProgress", "onHold", "overdue", "dueSoon" }) Assert.Equal(totals.GetProperty(key).GetInt32(), k.GetProperty(key).GetInt32());
        Assert.Equal(totals.GetProperty("completed").GetInt32(), k.GetProperty("completedThisCycle").GetInt32());
        var order = new[] { "overdue", "onHold", "inProgress", "dueSoon", "pending", "completedRecently", "upToDate" };
        var indexes = Rows(board).Select(r => Array.IndexOf(order, r.GetProperty("group").GetString())).ToList(); Assert.Equal(indexes.Order(), indexes);
        Assert.Equal(6, Rows(board).Count());
        var focused = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20reconciliation&discipline=electrical&focus=overdue"));
        Assert.Equal(k.ToString(), focused.GetProperty("kpis").ToString()); Assert.Single(Rows(focused));
    }

    [Fact]
    public async Task ETag_revalidates_without_body_but_changes_on_business_day_write_filters_and_access()
    {
        var f = await Start(); using var factory = f.Factory; db.SetColombo(2026, 11, 22);
        var first = await f.Api.Get(A + "/fac/dashboard?q=P09%20etag"); Assert.Equal(HttpStatusCode.OK, first.Status);
        var etag = first.Raw.Headers.ETag!.ToString();
        async Task<HttpResponseMessage> Conditional(string suffix = "") { var req = Http.Req(HttpMethod.Get, A + "/fac/dashboard?q=P09%20etag" + suffix, f.Management); req.Headers.TryAddWithoutValidation("If-None-Match", etag); return await f.Client.SendAsync(req); }
        var unchanged = await Conditional(); Assert.Equal(HttpStatusCode.NotModified, unchanged.StatusCode); Assert.Equal("", await unchanged.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await Conditional("&focus=overdue")).StatusCode);
        await f.CreateJobAsync("monthly", name: "P09 etag job"); Assert.Equal(HttpStatusCode.OK, (await Conditional()).StatusCode);
        var newResponse = await f.Api.Get(A + "/fac/dashboard?q=P09%20etag"); etag = newResponse.Raw.Headers.ETag!.ToString();
        db.SetColombo(2026, 11, 23); Assert.Equal(HttpStatusCode.OK, (await Conditional()).StatusCode); db.SetColombo(2026, 11, 22);
        try
        {
            await SetAccessAsync(f, EqRoles.EqTeam, false, EqFeatures.ExportExcel);
            Assert.Equal(HttpStatusCode.OK, (await Conditional()).StatusCode);
        }
        finally { await SetAccessAsync(f, EqRoles.EqTeam, true, EqFeatures.ExportExcel); }
    }

    [Fact]
    public async Task Historical_on_time_and_trend_include_closed_and_deactivated_jobs_and_exclude_period_checks()
    {
        var f = await Start(); using var factory = f.Factory; db.SetColombo(2026, 11, 22);
        var early = await f.CreateJobAsync("monthly", lastDoneOn: "2026-11-01", name: "P09 history early", discipline: "civil", mode: "inHouse", picName: "P09 PIC");
        await f.Api.Ok(f.ProgressAsync(early, 1, "2026-11-22", confirm: true)); early = await f.JobAsync(Fac.Id(early));
        await f.Api.Ok(f.Api.Post($"{A}/fac/jobs/{Fac.Id(early)}/deactivate", new { version = Fac.Version(early), reason = "Synthetic deactivation" }));
        var late = await f.CreateJobAsync("monthly", lastDoneOn: "2026-09-01", name: "P09 history late", discipline: "civil", mode: "inHouse", picName: "P09 PIC");
        await f.Api.Ok(f.ProgressAsync(late, 1, "2026-11-22", confirm: true));
        var daily = await f.CreateJobAsync("daily", name: "P09 history daily", discipline: "civil", mode: "inHouse", picName: "P09 PIC");
        await f.Api.Ok(f.Api.Post($"{A}/fac/jobs/{Fac.Id(daily)}/done-today", new { periodStart = "2026-11-22", cycleVersion = (string?)null }));
        var d = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20history&discipline=civil&mode=inHouse"));
        Assert.Equal(2, d.GetProperty("kpis").GetProperty("onTimeBasis").GetProperty("total").GetInt32()); Assert.Equal(50m, d.GetProperty("kpis").GetProperty("onTimePercent30d").GetDecimal());
        Assert.Equal(2, d.GetProperty("completionTrend").GetProperty("weeks").EnumerateArray().Sum(w => w.GetProperty("byDiscipline").GetProperty("civil").GetInt32()));
        Assert.Equal(1, d.GetProperty("kpis").GetProperty("todaysChecks").GetProperty("done").GetInt32());
        var empty = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20history&discipline=mechanical")); Assert.Equal(JsonValueKind.Null, empty.GetProperty("kpis").GetProperty("onTimePercent30d").ValueKind);
    }

    [Fact]
    public async Task All_filters_and_display_switch_apply_to_ticker_proof_due_load_and_counts()
    {
        var f = await Start(); using var factory = f.Factory;
        var job = await f.CreateJobAsync("monthly", quantity: 2, lastDoneOn: "2026-11-01", name: "P09 blocks proof", discipline: "mechanical", mode: "outsource");
        var upload = await f.UploadPhotoAsync(Fac.Png(20, 20), "proof.png"); var uploadId = upload.Body.GetProperty("uploadId").GetGuid();
        await f.Api.Ok(f.ProgressAsync(job, 1, "2026-11-22", photos: [uploadId])); job = await f.JobAsync(Fac.Id(job));
        var d = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20blocks&discipline=mechanical&mode=outsource"));
        Assert.Single(d.GetProperty("latestProof").EnumerateArray()); Assert.Single(d.GetProperty("ticker").EnumerateArray());
        Assert.Equal(8, d.GetProperty("dueLoad").GetProperty("weeks").GetArrayLength());
        Assert.Equal(1, d.GetProperty("dueLoad").GetProperty("weeks").EnumerateArray().Sum(w => w.GetProperty("byDiscipline").GetProperty("mechanical").GetInt32()));
        var mismatched = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20blocks&mode=inHouse")); Assert.Empty(mismatched.GetProperty("ticker").EnumerateArray()); Assert.Empty(mismatched.GetProperty("latestProof").EnumerateArray());
        await f.Api.Ok(f.Api.Put($"{A}/fac/jobs/{Fac.Id(job)}/display", new { version = Fac.Version(job), showOnDashboard = false, reason = "P09 synthetic" }));
        var hidden = await f.Api.Ok(f.Api.Get(A + "/fac/dashboard?q=P09%20blocks")); Assert.Empty(Rows(hidden)); Assert.Empty(hidden.GetProperty("latestProof").EnumerateArray()); Assert.Empty(hidden.GetProperty("ticker").EnumerateArray()); Assert.Equal(0, hidden.GetProperty("kpis").GetProperty("totalActive").GetInt32());
        var denied = await f.Api.Get($"{A}/fac/jobs/{Fac.Id(job)}", asUser: f.Management); Assert.Equal(HttpStatusCode.OK, denied.Status); // Jobs-view remains allowed; dashboard-only resource rule is tested below.
    }

    [Fact]
    public async Task Feature_policies_protect_every_new_route_and_dashboard_only_detail_and_photo()
    {
        var f = await Start(); using var factory = f.Factory;
        var job = await f.CreateJobAsync("monthly", name: "P09 access shown");
        try
        {
            await SetAccessAsync(f, EqRoles.Management, false, EqFeatures.FacJobsView);
            Assert.Equal(HttpStatusCode.OK, (await f.Api.Get($"{A}/fac/jobs/{Fac.Id(job)}", f.Management)).Status);
            job = await f.JobAsync(Fac.Id(job)); await f.Api.Ok(f.Api.Put($"{A}/fac/jobs/{Fac.Id(job)}/display", new { version = Fac.Version(job), showOnDashboard = false }));
            Assert.Equal(HttpStatusCode.NotFound, (await f.Api.Get($"{A}/fac/jobs/{Fac.Id(job)}", f.Management)).Status);
            await SetAccessAsync(f, EqRoles.Management, false, EqFeatures.FacDashboardView);
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Get(A + "/fac/dashboard", f.Management)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Get(A + "/fac/photos/11111111-1111-4111-8111-111111111111/content?variant=thumb", f.Management)).Status);
            await SetAccessAsync(f, EqRoles.Management, false, EqFeatures.EqFleetView);
            foreach (var route in new[] { "/fleet", "/equipment/11111111-1111-4111-8111-111111111111", "/equipment/11111111-1111-4111-8111-111111111111/hierarchy", "/equipment/11111111-1111-4111-8111-111111111111/current-state/technical" }) Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Get(A + route, f.Management)).Status);
            // Other roles' granted views and server-side write ceilings remain independent.
            Assert.Equal(HttpStatusCode.OK, (await f.Api.Get(A + "/fac/dashboard", f.EqTeam)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Api.Post(A + "/fac/jobs/11111111-1111-4111-8111-111111111111/hold", new { reason = "No permission" }, asUser: f.Management)).Status);
        }
        finally { await SetAccessAsync(f, EqRoles.Management, true, EqFeatures.FacJobsView, EqFeatures.FacDashboardView, EqFeatures.EqFleetView); }
    }

    // This class shares a disposable database, so role-wide changes must not leak into another case.
    private static async Task SetAccessAsync(Fac f, string role, bool enabled, params string[] features)
    {
        var access = await f.Api.Ok(f.Api.Get(A + "/admin/access"));
        var changes = features.Select(feature => new { roleCode = role, featureKey = feature, isOn = enabled }).ToArray();
        await f.Api.Ok(f.Api.Put(A + "/admin/access", new { version = access.GetProperty("version").GetInt64(), changes, reason = "P09 test access fixture" }));
    }
}
