using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.Http;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>Path base, asset, SPA fallback, error shape and the absence of any development bypass (real fail-closed host, no test auth).</summary>
public class SubpathHostTests : IClassFixture<EqFactory>
{
    private readonly EqFactory _factory;
    private readonly HttpClient _client;

    public SubpathHostTests(EqFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient(new() { AllowAutoRedirect = false });
    }

    private const string Html = "text/html,application/xhtml+xml";

    [Fact]
    public async Task Liveness_is_served_under_the_path_base()
    {
        var r = await _client.GetAsync("/eq-maintenance/health/live");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Contains("Healthy", await r.Content.ReadAsStringAsync());
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
    }

    [Theory]
    [InlineData("/health/live")]
    [InlineData("/")]
    [InlineData("/api/v1/session")]
    [InlineData("/eq-maintenance-other/health/live")]
    [InlineData("/other/eq-maintenance/health/live")]
    public async Task Requests_outside_the_path_base_are_404_problems(string path)
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, path, accept: Html));
        var (status, code, body) = await ProblemAsync(r);
        Assert.Equal(404, status);
        Assert.Equal("not_found", code);
        Assert.DoesNotContain("<html", body, StringComparison.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("/eq-maintenance")]
    [InlineData("/eq-maintenance/")]
    [InlineData("/eq-maintenance/eq/fleet")]
    [InlineData("/eq-maintenance/eq/fleet?status=isolated")]
    [InlineData("/eq-maintenance/eq/equipment/0b8f6a52-1f0c-4a2e-9a63-0d4b9c9d2f10?main=01&sub=011&mode=overall")]
    [InlineData("/eq-maintenance/eq/jobs/spare-parts")]
    [InlineData("/eq-maintenance/fac/dashboard?tv=1")]
    [InlineData("/eq-maintenance/fac/dashboard/jobs/abc-1")]
    [InlineData("/eq-maintenance/admin/eq/equipment")]
    [InlineData("/eq-maintenance/something/unknown/deep/link")]
    [InlineData("/EQ-Maintenance/eq/fleet")]
    public async Task Deep_links_reload_into_the_spa_shell_without_a_session(string path)
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, path, accept: Html));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.StartsWith("text/html", r.Content.Headers.ContentType?.MediaType ?? "");
        var body = await r.Content.ReadAsStringAsync();
        Assert.Contains("<div id=\"root\">", body);
        Assert.Equal("no-cache", r.Headers.CacheControl?.ToString());
        Assert.Contains("default-src 'self'", r.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Equal("nosniff", r.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("SAMEORIGIN", r.Headers.GetValues("X-Frame-Options").Single());
        Assert.Equal("same-origin", r.Headers.GetValues("Referrer-Policy").Single());
    }

    [Fact]
    public async Task Head_navigation_returns_headers_only()
    {
        var r = await _client.SendAsync(Req(HttpMethod.Head, "/eq-maintenance/eq/fleet", accept: Html));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Empty(await r.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task Built_assets_resolve_under_the_subpath_with_long_cache_and_correct_type()
    {
        var js = await _client.GetAsync("/eq-maintenance/assets/app.js");
        Assert.Equal(HttpStatusCode.OK, js.StatusCode);
        Assert.Contains("javascript", js.Content.Headers.ContentType?.MediaType);
        Assert.Contains("immutable", js.Headers.CacheControl?.ToString());
        var css = await _client.GetAsync("/eq-maintenance/assets/app.css");
        Assert.Equal("text/css", css.Content.Headers.ContentType?.MediaType);
        var index = await _client.GetAsync("/eq-maintenance/index.html");
        Assert.Equal("no-cache", index.Headers.CacheControl?.ToString());
    }

    [Theory]
    [InlineData("/eq-maintenance/assets/missing.js")]
    [InlineData("/eq-maintenance/assets/missing.css")]
    [InlineData("/eq-maintenance/favicon.ico")]
    public async Task Missing_assets_are_404_and_never_fall_back_to_the_shell(string path)
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, path, accept: "*/*"));
        var (status, code, body) = await ProblemAsync(r);
        Assert.Equal(404, status);
        Assert.Equal("not_found", code);
        Assert.DoesNotContain("<div id=\"root\">", body);
        // Same with a browser-like Accept: an extension means it is a file request, not a navigation.
        var withHtml = await _client.SendAsync(Req(HttpMethod.Get, path, accept: Html));
        Assert.Equal(HttpStatusCode.NotFound, withHtml.StatusCode);
    }

    [Theory]
    [InlineData("/eq-maintenance/assets/..%2f..%2fappsettings.json")]
    [InlineData("/eq-maintenance/assets/%2e%2e/appsettings.json")]
    [InlineData("/eq-maintenance/appsettings.json")]
    [InlineData("/eq-maintenance/assets/..\\..\\appsettings.json")]
    [InlineData("/eq-maintenance/Cict.EqMaintenance.Api.dll")]
    public async Task Static_files_never_expose_anything_outside_the_web_root(string path)
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, path, accept: "*/*"));
        Assert.NotEqual(HttpStatusCode.OK, r.StatusCode);
        Assert.DoesNotContain("ConnectionStrings", await r.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Navigation_without_text_html_accept_does_not_get_the_shell()
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/eq/fleet", accept: "application/json"));
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    [Fact]
    public async Task Non_get_methods_on_page_routes_are_not_served_the_shell()
    {
        var r = await _client.SendAsync(Req(HttpMethod.Post, "/eq-maintenance/eq/fleet", accept: Html));
        Assert.NotEqual(HttpStatusCode.OK, r.StatusCode);
    }

    [Theory]
    [InlineData("/eq-maintenance/api/v1/not-a-route")]
    [InlineData("/eq-maintenance/api/v2/session")]
    [InlineData("/eq-maintenance/api")]
    [InlineData("/eq-maintenance/internal/provisioning/users/4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11")]
    public async Task Unknown_api_and_internal_routes_are_json_404_never_the_shell(string path)
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, path, accept: Html));
        var (status, code, body) = await ProblemAsync(r);
        Assert.Equal(404, status);
        Assert.Equal("not_found", code);
        Assert.DoesNotContain("<div id=\"root\">", body);
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Provisioning_route_is_not_mapped_while_provisioning_is_disabled()
    {
        var r = await _client.SendAsync(Req(HttpMethod.Put, "/eq-maintenance/internal/provisioning/users/4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11"));
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
    }

    [Fact]
    public async Task Session_without_authentication_is_a_401_problem_with_correlation_and_no_internals()
    {
        var r = await _client.GetAsync("/eq-maintenance/api/v1/session");
        var (status, code, body) = await ProblemAsync(r);
        Assert.Equal(401, status);
        Assert.Equal("unauthenticated", code);
        using var doc = JsonDocument.Parse(body);
        Assert.False(string.IsNullOrWhiteSpace(doc.RootElement.GetProperty("correlationId").GetString()));
        foreach (var leak in new[] { "Exception", "StackTrace", "   at ", "ConnectionStrings", "Server=", _factory.OwnedStorageRoot })
            Assert.DoesNotContain(leak, body);
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
    }

    [Theory]
    [InlineData("X-Test-Sub")]
    [InlineData("X-Test-Roles")]
    [InlineData("X-Debug-User")]
    [InlineData("X-Forwarded-User")]
    [InlineData("X-Cict-Role")]
    public async Task There_is_no_header_based_bypass_in_the_runtime_host(string header)
    {
        var req = Req(HttpMethod.Get, "/eq-maintenance/api/v1/session");
        req.Headers.Add(header, "eq-maintenance:admin");
        req.Headers.Add("X-Test-Binding", Guid.NewGuid().ToString());
        var r = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }

    [Theory]
    [InlineData("/eq-maintenance/api/v1/session?access_token=abc")]
    [InlineData("/eq-maintenance/api/v1/session?role=eq-maintenance:admin")]
    [InlineData("/eq-maintenance/api/v1/session?dev=1")]
    public async Task There_is_no_query_based_bypass(string path) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync(path)).StatusCode);

    [Fact]
    public async Task A_bearer_header_is_not_accepted_as_a_scheme()
    {
        var req = Req(HttpMethod.Get, "/eq-maintenance/api/v1/session");
        req.Headers.TryAddWithoutValidation("Authorization", "Bearer not-a-real-token");
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.SendAsync(req)).StatusCode);
    }

    [Fact]
    public async Task Readiness_fails_closed_without_leaking_detail_when_the_database_is_unreachable()
    {
        var r = await _client.GetAsync("/eq-maintenance/health/ready");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, r.StatusCode);
        var body = await r.Content.ReadAsStringAsync();
        using var doc = JsonDocument.Parse(body);
        Assert.Equal(new[] { "database", "status", "storage" }, doc.RootElement.EnumerateObject().Select(p => p.Name).Order());
        Assert.Equal("Unavailable", doc.RootElement.GetProperty("database").GetString());
        Assert.Equal("Healthy", doc.RootElement.GetProperty("storage").GetString());
        Assert.DoesNotContain("Server=", body);
        Assert.DoesNotContain(_factory.OwnedStorageRoot, body);
    }
}

/// <summary>Role ceilings, the Access matrix and the profile binding, enforced by the policies on real HTTP requests (test auth only).</summary>
public sealed class AuthorizationPolicyTests : IDisposable
{
    private readonly EqFactory _factory;
    private readonly HttpClient _client;

    public AuthorizationPolicyTests()
    {
        _factory = new EqFactory { UseTestAuth = true };
        _client = _factory.CreateClient(new() { AllowAutoRedirect = false });
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
    }

    private TestUser User(params string[] roles)
    {
        var u = TestUser.New(roles);
        _factory.Profiles.Add(u);
        return u;
    }

    private async Task<(int Status, string Code)> Call(HttpMethod method, string probe, TestUser? user)
    {
        var r = await _client.SendAsync(Req(method, "/eq-maintenance/api/v1/_probe/" + probe, user));
        var (status, code, _) = await ProblemAsync(r);
        return (status, code);
    }

    [Theory]
    // role, method, probe, expected status, expected code
    [InlineData(EqRoles.Management, "GET", "fleet", 200, "")]
    [InlineData(EqRoles.Management, "GET", "jobs", 200, "")]
    [InlineData(EqRoles.Management, "GET", "export", 200, "")]
    [InlineData(EqRoles.Management, "POST", "work", 403, "forbidden_role")]
    [InlineData(EqRoles.Management, "POST", "fac-work", 403, "forbidden_role")]
    [InlineData(EqRoles.Management, "GET", "admin", 403, "forbidden_role")]
    [InlineData(EqRoles.EqTeam, "POST", "work", 200, "")]
    [InlineData(EqRoles.EqTeam, "POST", "fac-work", 403, "forbidden_role")]
    [InlineData(EqRoles.EqTeam, "GET", "admin", 403, "forbidden_role")]
    [InlineData(EqRoles.FacTeam, "POST", "fac-work", 200, "")]
    [InlineData(EqRoles.FacTeam, "POST", "work", 403, "forbidden_role")]
    [InlineData(EqRoles.FacTeam, "GET", "admin", 403, "forbidden_role")]
    [InlineData(EqRoles.Admin, "GET", "admin", 200, "")]
    [InlineData(EqRoles.Admin, "POST", "work", 200, "")]
    [InlineData(EqRoles.Admin, "POST", "fac-work", 200, "")]
    [InlineData(EqRoles.Admin, "GET", "any", 200, "")]
    [InlineData(EqRoles.Management, "GET", "any", 403, "forbidden_role")]
    public async Task Role_ceilings_are_enforced_per_endpoint(string role, string method, string probe, int status, string code)
    {
        var result = await Call(new HttpMethod(method), probe, User(role));
        Assert.Equal((status, code), result);
    }

    [Fact]
    public async Task Role_union_applies_to_users_with_several_roles()
    {
        var u = User(EqRoles.EqTeam, EqRoles.FacTeam);
        Assert.Equal((200, ""), await Call(HttpMethod.Post, "work", u));
        Assert.Equal((200, ""), await Call(HttpMethod.Post, "fac-work", u));
        Assert.Equal((403, "forbidden_role"), await Call(HttpMethod.Get, "admin", u));
    }

    [Fact]
    public async Task Without_a_session_every_protected_endpoint_is_401()
    {
        foreach (var (m, p) in new[] { ("GET", "fleet"), ("POST", "work"), ("GET", "admin"), ("GET", "any") })
            Assert.Equal((401, "unauthenticated"), await Call(new HttpMethod(m), p, null));
    }

    [Fact]
    public async Task An_endpoint_without_a_policy_or_with_an_unknown_feature_fails_closed()
    {
        var admin = User(EqRoles.Admin);
        Assert.Equal((401, "unauthenticated"), await Call(HttpMethod.Get, "nopolicy", null));
        Assert.Equal(403, (await Call(HttpMethod.Get, "unknown-feature", admin)).Status);
    }

    [Fact]
    public async Task The_matrix_can_switch_a_toggle_cell_off_and_the_answer_is_feature_disabled()
    {
        var m = User(EqRoles.Management);
        Assert.Equal((200, ""), await Call(HttpMethod.Get, "fleet", m));
        _factory.Overrides.Set(EqRoles.Management, EqFeatures.EqFleetView, false);
        Assert.Equal((403, "feature_disabled"), await Call(HttpMethod.Get, "fleet", m));
        // The other toggle cells are untouched.
        Assert.Equal((200, ""), await Call(HttpMethod.Get, "jobs", m));
    }

    [Fact]
    public async Task The_matrix_never_widens_a_ceiling_even_when_a_row_is_stored()
    {
        _factory.Overrides.Set(EqRoles.Management, EqFeatures.EqWork, true);
        _factory.Overrides.Set(EqRoles.Management, EqFeatures.AdminAccess, true);
        _factory.Overrides.Set(EqRoles.FacTeam, EqFeatures.EqWork, true);
        Assert.Equal((403, "forbidden_role"), await Call(HttpMethod.Post, "work", User(EqRoles.Management)));
        Assert.Equal((403, "forbidden_role"), await Call(HttpMethod.Get, "admin", User(EqRoles.Management)));
        Assert.Equal((403, "forbidden_role"), await Call(HttpMethod.Post, "work", User(EqRoles.FacTeam)));
    }

    [Fact]
    public async Task The_matrix_cannot_switch_off_an_admin_or_fixed_right()
    {
        _factory.Overrides.Set(EqRoles.Admin, EqFeatures.AdminAccess, false);
        _factory.Overrides.Set(EqRoles.EqTeam, EqFeatures.EqFleetView, false);
        Assert.Equal((200, ""), await Call(HttpMethod.Get, "admin", User(EqRoles.Admin)));
        Assert.Equal((200, ""), await Call(HttpMethod.Get, "fleet", User(EqRoles.EqTeam)));
    }

    [Fact]
    public async Task Profile_binding_problems_are_access_not_ready()
    {
        // Active profile but a different role set than the token.
        var mismatch = TestUser.New(EqRoles.Admin);
        _factory.Profiles.Add(mismatch, profileRoles: [EqRoles.Management]);
        Assert.Equal((403, "access_not_ready"), await Call(HttpMethod.Get, "fleet", mismatch));

        var inactive = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(inactive, active: false);
        Assert.Equal((403, "access_not_ready"), await Call(HttpMethod.Get, "fleet", inactive));

        var unknown = TestUser.New(EqRoles.EqTeam); // never provisioned
        Assert.Equal((403, "access_not_ready"), await Call(HttpMethod.Get, "fleet", unknown));

        // Binding of another subject.
        var owner = User(EqRoles.EqTeam);
        var stolen = new TestUser(Guid.NewGuid(), owner.Binding, owner.Roles);
        Assert.Equal((403, "access_not_ready"), await Call(HttpMethod.Get, "fleet", stolen));

        // Role not in the EQ set only.
        var foreign = new TestUser(Guid.NewGuid(), Guid.NewGuid(), ["PortalAdmin"]);
        Assert.Equal((403, "access_not_ready"), await Call(HttpMethod.Get, "fleet", foreign));
    }

    [Fact]
    public async Task Upper_case_or_missing_identifiers_in_the_token_are_not_accepted()
    {
        var u = User(EqRoles.EqTeam);
        var req = Req(HttpMethod.Get, "/eq-maintenance/api/v1/_probe/fleet");
        req.Headers.Add("X-Test-Sub", u.Subject.ToString().ToUpperInvariant());
        req.Headers.Add("X-Test-Binding", u.Binding.ToString());
        req.Headers.Add("X-Test-Roles", EqRoles.EqTeam);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.SendAsync(req)).StatusCode);

        var noBinding = Req(HttpMethod.Get, "/eq-maintenance/api/v1/_probe/fleet");
        noBinding.Headers.Add("X-Test-Sub", u.Subject.ToString());
        noBinding.Headers.Add("X-Test-Roles", EqRoles.EqTeam);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.SendAsync(noBinding)).StatusCode);
    }

    [Fact]
    public async Task Session_reports_effective_features_navigation_and_read_only_capabilities_for_management()
    {
        var r = await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", User(EqRoles.Management)));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        Assert.Equal("EQ & FAC Asset Management", root.GetProperty("application").GetProperty("displayName").GetString());
        Assert.Equal("/eq-maintenance", root.GetProperty("application").GetProperty("pathBase").GetString());
        var access = root.GetProperty("access");
        Assert.False(access.GetProperty("admin").GetBoolean());
        Assert.False(access.GetProperty("noAccess").GetBoolean());
        Assert.Equal("/eq/fleet", access.GetProperty("defaultLanding").GetString());
        Assert.Equal(["eq", "fac"], access.GetProperty("sections").EnumerateArray().Select(s => s.GetProperty("code").GetString()!));
        var caps = root.GetProperty("capabilities");
        foreach (var write in new[] { "jobWrite", "jobComplete", "statusSet", "sparePartUpdate", "facWork", "facOneTimeAdd", "facMasterList", "configManage", "jobCorrect" })
            Assert.False(caps.GetProperty(write).GetBoolean(), write);
        Assert.True(caps.GetProperty("export").GetBoolean());
        Assert.Equal("Asia/Colombo", root.GetProperty("settings").GetProperty("businessTimeZone").GetString());
        Assert.Matches(@"^\d{4}-\d{2}-\d{2}$", root.GetProperty("businessDate").GetString()!);
    }

    [Fact]
    public async Task Session_still_succeeds_with_no_access_so_the_no_access_page_can_show()
    {
        foreach (var f in new[] { EqFeatures.EqFleetView, EqFeatures.EqJobsView, EqFeatures.FacDashboardView, EqFeatures.FacJobsView, EqFeatures.ExportExcel })
            _factory.Overrides.Set(EqRoles.Management, f, false);
        var m = User(EqRoles.Management);
        var r = await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", m));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
        Assert.True(doc.RootElement.GetProperty("access").GetProperty("noAccess").GetBoolean());
        Assert.Equal(JsonValueKind.Null, doc.RootElement.GetProperty("access").GetProperty("defaultLanding").ValueKind);
        // Every data endpoint is 403 feature_disabled.
        Assert.Equal((403, "feature_disabled"), await Call(HttpMethod.Get, "fleet", m));
    }

    [Fact]
    public async Task Page_routes_return_the_shell_with_403_for_a_signed_in_user_without_the_feature()
    {
        var eq = User(EqRoles.EqTeam);
        var r = await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/admin/eq/equipment", eq, "text/html"));
        Assert.Equal(HttpStatusCode.Forbidden, r.StatusCode);
        Assert.Contains("<div id=\"root\">", await r.Content.ReadAsStringAsync());   // the shell carries no record data

        _factory.Overrides.Set(EqRoles.Management, EqFeatures.EqJobsView, false);
        var m = User(EqRoles.Management);
        Assert.Equal(HttpStatusCode.Forbidden, (await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/eq/jobs/special", m, "text/html"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/eq/fleet", m, "text/html"))).StatusCode);
        // Admin sees admin pages; no session gets 200 so the session client can sign in.
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/admin/eq/equipment", User(EqRoles.Admin), "text/html"))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(Req(HttpMethod.Get, "/eq-maintenance/admin/eq/equipment", null, "text/html"))).StatusCode);
    }
}
