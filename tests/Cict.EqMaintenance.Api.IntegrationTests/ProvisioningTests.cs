using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// P05 provisioning convergence on a real disposable LocalDB database (API_CONTRACT s5, DATA_CONTRACT s7, AUTH04): credential,
/// create / unchanged / updated / deactivate, stale and conflicting revisions, expected-local-ID checks, user-name ownership,
/// validation, the echo Identity checks, the ledger and audit rows, a concurrent first-create race and the end-to-end session.
/// </summary>
public sealed class ProvisioningTests : IClassFixture<DisposableDbFixture>, IDisposable
{
    private const string Header = "X-CICT-Provisioning-Credential";
    private readonly DisposableDbFixture _db;
    private readonly string _credential = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
    private readonly SharedAuthTokens _tokens = new();
    private readonly EqFactory _factory;
    private readonly HttpClient _client;

    public ProvisioningTests(DisposableDbFixture db)
    {
        _db = db;
        _factory = new EqFactory { ConnectionString = db.Connection, UseRealProfiles = true, Tokens = _tokens, UseProbes = true };
        _factory.ExtraSettings["EqProvisioning:Enabled"] = "true";
        _factory.ExtraSettings["EqProvisioning:Credential"] = _credential;
        _client = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = false });
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
        _tokens.Dispose();
    }

    private static string Hash(string seed) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(seed)));

    private static Dictionary<string, object?> Body(Guid subject, long revision, string[] roles, bool active = true, Guid? expected = null,
        string? userName = null, string? hash = null, string displayName = "Synthetic EQ User", string? email = "synthetic.eq@example.test") => new()
    {
        ["subjectId"] = subject,
        ["expectedLocalUserId"] = expected,
        ["desiredRevision"] = revision,
        ["desiredStateHash"] = hash ?? Hash($"{subject}:{revision}:{string.Join(',', roles)}:{active}"),
        ["userName"] = userName ?? "syn." + subject.ToString("N")[..10],
        ["displayName"] = displayName,
        ["email"] = email,
        ["appRoleCodes"] = roles,
        ["active"] = active,
        ["attributes"] = new Dictionary<string, string>(),
    };

    private async Task<(int Status, string Code, JsonElement Body)> PutAsync(Guid subject, object body, string? credential = "", string? routeSubject = null)
    {
        using var req = new HttpRequestMessage(HttpMethod.Put, $"/eq-maintenance/internal/provisioning/users/{routeSubject ?? subject.ToString("D")}")
        {
            Content = JsonContent.Create(body),
        };
        if (credential is not null) req.Headers.TryAddWithoutValidation(Header, credential.Length == 0 ? _credential : credential);
        using var r = await _client.SendAsync(req);
        var text = await r.Content.ReadAsStringAsync();
        var json = text.Length > 0 ? JsonDocument.Parse(text).RootElement.Clone() : default;
        var code = json.ValueKind == JsonValueKind.Object && json.TryGetProperty("code", out var c) ? c.GetString() ?? "" : "";
        return ((int)r.StatusCode, code, json);
    }

    /// <summary>The same field-by-field echo check that Identity's HttpAppConvergenceConnector applies before marking Ready.</summary>
    private static void AssertEcho(Dictionary<string, object?> request, JsonElement response, string outcome)
    {
        Assert.Equal(outcome, response.GetProperty("outcome").GetString());
        Assert.Equal((Guid)request["subjectId"]!, response.GetProperty("subjectId").GetGuid());
        Assert.NotEqual(Guid.Empty, response.GetProperty("localUserId").GetGuid());
        if (request["expectedLocalUserId"] is Guid expected) Assert.Equal(expected, response.GetProperty("localUserId").GetGuid());
        Assert.Equal((long)request["desiredRevision"]!, response.GetProperty("appliedRevision").GetInt64());
        Assert.Equal((string)request["desiredStateHash"]!, response.GetProperty("appliedStateHash").GetString());
        Assert.Equal((string)request["userName"]!, response.GetProperty("userName").GetString());
        Assert.Equal((string)request["displayName"]!, response.GetProperty("displayName").GetString());
        Assert.Equal((string?)request["email"], response.GetProperty("email").GetString());
        Assert.Equal((bool)request["active"]!, response.GetProperty("active").GetBoolean());
        Assert.Equal(((string[])request["appRoleCodes"]!).Order(StringComparer.Ordinal),
            response.GetProperty("appRoleCodes").EnumerateArray().Select(e => e.GetString()!).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task A_missing_or_wrong_credential_is_401_and_changes_nothing()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var body = Body(subject, 1, [EqRoles.EqTeam]);
        Assert.Equal(401, (await PutAsync(subject, body, credential: null)).Status);
        Assert.Equal(401, (await PutAsync(subject, body, credential: "wrong-" + _credential)).Status);
        Assert.Equal(401, (await PutAsync(subject, body, credential: _credential[..^1])).Status);
        Assert.Equal(401, (await PutAsync(subject, body, credential: _credential.ToLowerInvariant() + "x")).Status);
        await using var ctx = _db.NewContext();
        Assert.False(await ctx.UserProfiles.AnyAsync(p => p.PortalSubjectId == subject));
    }

    [Fact]
    public async Task Create_retry_update_and_deactivate_converge_exactly_one_profile_with_ledger_and_audit()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var create = Body(subject, 1, [EqRoles.EqTeam]);
        var (status, _, created) = await PutAsync(subject, create);
        Assert.Equal(200, status);
        AssertEcho(create, created, "created");
        var localId = created.GetProperty("localUserId").GetGuid();

        // Same revision and state (Identity retry after a lost response): idempotent.
        var (s2, _, unchanged) = await PutAsync(subject, create);
        Assert.Equal(200, s2);
        AssertEcho(create, unchanged, "unchanged");
        Assert.Equal(localId, unchanged.GetProperty("localUserId").GetGuid());

        // Next revision adds FAC Team and renames; expected local ID is now known to Identity.
        var update = Body(subject, 2, [EqRoles.EqTeam, EqRoles.FacTeam], expected: localId, displayName: "Synthetic EQ User Renamed");
        var (s3, _, updated) = await PutAsync(subject, update);
        Assert.Equal(200, s3);
        AssertEcho(update, updated, "updated");

        // Revoke: inactive with no roles. The profile stays so history remains readable.
        var deactivate = Body(subject, 3, [], active: false, expected: localId);
        var (s4, _, deactivated) = await PutAsync(subject, deactivate);
        Assert.Equal(200, s4);
        AssertEcho(deactivate, deactivated, "updated");

        await using var ctx = _db.NewContext();
        var profiles = await ctx.UserProfiles.Include(p => p.Roles).Where(p => p.PortalSubjectId == subject).ToListAsync();
        var profile = Assert.Single(profiles);
        Assert.Equal(localId, profile.ProfileId);
        Assert.False(profile.IsActive);
        Assert.Empty(profile.Roles);
        Assert.Equal(3, profile.PortalProjectionRevision);
        var events = await ctx.ProvisioningEvents.Where(e => e.SubjectId == subject).OrderBy(e => e.Id).Select(e => e.Outcome).ToListAsync();
        Assert.Equal(["created", "unchanged", "updated", "updated"], events);
        var audit = await ctx.AuditEntries.Where(a => a.EntityType == "UserProfile" && a.EntityId == localId.ToString()).OrderBy(a => a.Id).ToListAsync();
        Assert.Equal(3, audit.Count);
        Assert.All(audit, a =>
        {
            Assert.Equal("provisioning.converge", a.Action);
            // R03 F5: a server-to-server convergence has no human actor; the target is never recorded as the actor.
            Assert.Null(a.ActorProfileId);
            Assert.Null(a.ActorSubjectId);
            Assert.DoesNotContain("Synthetic", a.AfterJson ?? "", StringComparison.Ordinal);
            Assert.DoesNotContain("example.test", (a.AfterJson ?? "") + (a.BeforeJson ?? ""), StringComparison.Ordinal);
        });
        Assert.False(await ctx.AuditEntries.AnyAsync(a => a.ActorSubjectId == subject));
        // The deactivation (last row) is still traceable to its target through the profile and the ledger.
        var deactivation = audit[^1];
        Assert.Contains("\"active\":false", deactivation.AfterJson ?? "", StringComparison.Ordinal);
        Assert.Equal(localId.ToString("D"), deactivation.EntityId);
        var ledger = await ctx.ProvisioningEvents.Where(e => e.SubjectId == subject && e.CorrelationId == deactivation.CorrelationId).ToListAsync();
        var ledgerRow = Assert.Single(ledger);
        Assert.Equal(localId, ledgerRow.ProfileId);
        Assert.False(ledgerRow.Active);
    }

    [Fact]
    public async Task Stale_and_conflicting_revisions_and_local_id_mismatches_are_409_and_never_override_current_state()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var (_, _, created) = await PutAsync(subject, Body(subject, 5, [EqRoles.Management]));
        var localId = created.GetProperty("localUserId").GetGuid();

        Assert.Equal((409, "stale_revision"), Trim(await PutAsync(subject, Body(subject, 4, [EqRoles.Admin], expected: localId))));
        Assert.Equal((409, "revision_hash_conflict"), Trim(await PutAsync(subject, Body(subject, 5, [EqRoles.Management], hash: Hash("different")))));
        var sameHashOtherState = Body(subject, 5, [EqRoles.Admin], hash: (string)Body(subject, 5, [EqRoles.Management])["desiredStateHash"]!);
        Assert.Equal((409, "revision_state_conflict"), Trim(await PutAsync(subject, sameHashOtherState)));
        Assert.Equal((409, "local_user_mismatch"), Trim(await PutAsync(subject, Body(subject, 6, [EqRoles.Admin], expected: Guid.NewGuid()))));
        var unknown = Guid.NewGuid();
        Assert.Equal((409, "local_user_missing"), Trim(await PutAsync(unknown, Body(unknown, 1, [EqRoles.Admin], expected: Guid.NewGuid()))));

        await using var ctx = _db.NewContext();
        var profile = await ctx.UserProfiles.Include(p => p.Roles).SingleAsync(p => p.PortalSubjectId == subject);
        Assert.Equal(5, profile.PortalProjectionRevision);
        Assert.Equal([EqRoles.Management], profile.Roles.Select(r => r.RoleCode));
        Assert.False(await ctx.UserProfiles.AnyAsync(p => p.PortalSubjectId == unknown));
        var rejected = await ctx.ProvisioningEvents.Where(e => e.SubjectId == subject && e.Outcome == "rejected").Select(e => e.FailureCode).ToListAsync();
        Assert.Equal(["stale_revision", "revision_hash_conflict", "revision_state_conflict", "local_user_mismatch"], rejected);
    }

    [Fact]
    public async Task A_user_name_owned_by_another_subject_is_409_and_identity_is_never_matched_by_name()
    {
        _db.RequireDb();
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var name = "shared." + Guid.NewGuid().ToString("N")[..8];
        Assert.Equal(200, (await PutAsync(first, Body(first, 1, [EqRoles.EqTeam], userName: name))).Status);
        Assert.Equal((409, "username_conflict"), Trim(await PutAsync(second, Body(second, 1, [EqRoles.EqTeam], userName: "  " + name.ToUpperInvariant() + " "))));
        await using var ctx = _db.NewContext();
        Assert.False(await ctx.UserProfiles.AnyAsync(p => p.PortalSubjectId == second));
    }

    [Theory]
    [InlineData("unknown role")]
    [InlineData("duplicate roles")]
    [InlineData("active without role")]
    [InlineData("upper-case hash")]
    [InlineData("short hash")]
    [InlineData("revision zero")]
    [InlineData("blank user name")]
    [InlineData("attributes")]
    [InlineData("other app role")]
    public async Task Invalid_requests_are_400_invalid_provisioning_request(string variant)
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var body = Body(subject, 1, [EqRoles.EqTeam]);
        switch (variant)
        {
            case "unknown role": body["appRoleCodes"] = new[] { "eq-maintenance:superuser" }; break;
            case "duplicate roles": body["appRoleCodes"] = new[] { EqRoles.EqTeam, EqRoles.EqTeam }; break;
            case "active without role": body["appRoleCodes"] = Array.Empty<string>(); break;
            case "upper-case hash": body["desiredStateHash"] = ((string)body["desiredStateHash"]!).ToUpperInvariant(); break;
            case "short hash": body["desiredStateHash"] = "abc"; break;
            case "revision zero": body["desiredRevision"] = 0L; break;
            case "blank user name": body["userName"] = "   "; break;
            case "attributes": body["attributes"] = new Dictionary<string, string> { ["maximoPersonId"] = "X" }; break;
            case "other app role": body["appRoleCodes"] = new[] { "safety:admin" }; break;
        }
        Assert.Equal((400, "invalid_provisioning_request"), Trim(await PutAsync(subject, body)));
        await using var ctx = _db.NewContext();
        Assert.False(await ctx.UserProfiles.AnyAsync(p => p.PortalSubjectId == subject));
    }

    [Fact]
    public async Task Shape_and_subject_errors_are_refused_before_any_change()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var body = Body(subject, 1, [EqRoles.EqTeam]);
        Assert.Equal((400, "subject_mismatch"), Trim(await PutAsync(Guid.NewGuid(), body)));
        Assert.Equal((400, "invalid_provisioning_request"), Trim(await PutAsync(subject, body, routeSubject: subject.ToString("D").ToUpperInvariant())));
        Assert.Equal((400, "invalid_provisioning_request"), Trim(await PutAsync(subject, body, routeSubject: "not-a-guid")));
        var extra = new Dictionary<string, object?>(body) { ["localUserId"] = Guid.NewGuid() };
        Assert.Equal((400, "invalid_provisioning_request"), Trim(await PutAsync(subject, extra)));
        var missing = new Dictionary<string, object?>(body);
        missing.Remove("active");
        Assert.Equal((400, "invalid_provisioning_request"), Trim(await PutAsync(subject, missing)));

        using var text = new HttpRequestMessage(HttpMethod.Put, $"/eq-maintenance/internal/provisioning/users/{subject:D}") { Content = new StringContent("{}", Encoding.UTF8, "text/plain") };
        text.Headers.TryAddWithoutValidation(Header, _credential);
        Assert.Equal(HttpStatusCode.UnsupportedMediaType, (await _client.SendAsync(text)).StatusCode);
        using var huge = new HttpRequestMessage(HttpMethod.Put, $"/eq-maintenance/internal/provisioning/users/{subject:D}")
        {
            Content = new StringContent("{\"userName\":\"" + new string('a', 20_000) + "\"}", Encoding.UTF8, "application/json"),
        };
        huge.Headers.TryAddWithoutValidation(Header, _credential);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, (await _client.SendAsync(huge)).StatusCode);

        await using var ctx = _db.NewContext();
        Assert.False(await ctx.UserProfiles.AnyAsync(p => p.PortalSubjectId == subject));
    }

    [Fact]
    public async Task Concurrent_first_creates_for_one_subject_leave_exactly_one_profile()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var body = Body(subject, 1, [EqRoles.FacTeam]);
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => PutAsync(subject, body)));
        Assert.All(results, r => Assert.Equal(200, r.Status));
        Assert.Single(results.Select(r => r.Body.GetProperty("localUserId").GetGuid()).Distinct());
        Assert.Equal(1, results.Count(r => r.Body.GetProperty("outcome").GetString() == "created"));
        await using var ctx = _db.NewContext();
        Assert.Equal(1, await ctx.UserProfiles.CountAsync(p => p.PortalSubjectId == subject));
    }

    [Fact]
    public async Task A_provisioned_profile_opens_the_session_and_deactivation_or_stale_roles_close_it()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var (_, _, created) = await PutAsync(subject, Body(subject, 1, [EqRoles.EqTeam, EqRoles.FacTeam]));
        var localId = created.GetProperty("localUserId").GetGuid();

        var token = _tokens.Issue(subject, localId, [EqRoles.EqTeam, EqRoles.FacTeam]);
        using (var ok = await _client.SendAsync(CookieHttp.Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", token)))
            Assert.Equal(HttpStatusCode.OK, ok.StatusCode);

        // Roles converge to EQ Team only; a still-valid token that names FAC Team no longer matches (stale projection).
        await PutAsync(subject, Body(subject, 2, [EqRoles.EqTeam], expected: localId));
        using (var stale = await _client.SendAsync(CookieHttp.Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", token)))
            Assert.Equal((403, "access_not_ready"), Trim(await Http.ProblemAsync(stale)));

        await PutAsync(subject, Body(subject, 3, [], active: false, expected: localId));
        var after = _tokens.Issue(subject, localId, [EqRoles.EqTeam]);
        using (var disabled = await _client.SendAsync(CookieHttp.Req(HttpMethod.Get, "/eq-maintenance/api/v1/session", after)))
            Assert.Equal((403, "access_not_ready"), Trim(await Http.ProblemAsync(disabled)));
    }

    [Fact]
    public async Task The_provisioning_route_ignores_browser_sessions_and_is_exempt_only_from_browser_csrf()
    {
        _db.RequireDb();
        var subject = Guid.NewGuid();
        var admin = _tokens.Issue(Guid.NewGuid(), Guid.NewGuid(), [EqRoles.Admin]);
        // A browser session with a valid CSRF value is still not a provisioning credential.
        using var browser = CookieHttp.Req(HttpMethod.Put, $"/eq-maintenance/internal/provisioning/users/{subject:D}", admin, csrf: true);
        browser.Content = JsonContent.Create(Body(subject, 1, [EqRoles.Admin]));
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.SendAsync(browser)).StatusCode);
        // The credential works with a cookie present and without CSRF/Origin (server-to-server call).
        using var service = CookieHttp.Req(HttpMethod.Put, $"/eq-maintenance/internal/provisioning/users/{subject:D}", admin, origin: null);
        service.Headers.TryAddWithoutValidation(Header, _credential);
        service.Content = JsonContent.Create(Body(subject, 1, [EqRoles.Admin]));
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(service)).StatusCode);
        // Other methods and paths under /internal are JSON 404.
        using var get = new HttpRequestMessage(HttpMethod.Get, $"/eq-maintenance/internal/provisioning/users/{subject:D}");
        get.Headers.TryAddWithoutValidation(Header, _credential);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.SendAsync(get)).StatusCode);
    }

    private static (int, string) Trim((int Status, string Code, JsonElement Body) r) => (r.Status, r.Code);
    private static (int, string) Trim((int Status, string Code, string Body) r) => (r.Status, r.Code);
}

public sealed class ProvisioningDisabledTests
{
    [Fact]
    public async Task Disabled_provisioning_is_a_json_404_that_identity_classifies_as_not_supported()
    {
        using var f = new EqFactory();
        using var client = f.CreateClient();
        using var req = new HttpRequestMessage(HttpMethod.Put, "/eq-maintenance/internal/provisioning/users/4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11")
        {
            Content = JsonContent.Create(new { subjectId = "4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11" }),
        };
        req.Headers.TryAddWithoutValidation("X-CICT-Provisioning-Credential", new string('x', 40));
        using var r = await client.SendAsync(req);
        var (status, code, body) = await Http.ProblemAsync(r);
        Assert.Equal((404, "not_found"), (status, code));
        Assert.DoesNotContain("<div id=\"root\">", body);
    }

    [Theory]
    [InlineData("")]
    [InlineData("short-credential")]
    [InlineData(" 0123456789abcdef0123456789abcdef ")]
    public void Enabling_provisioning_without_a_strong_runtime_credential_stops_the_host(string credential)
    {
        using var f = new EqFactory();
        f.ExtraSettings["EqProvisioning:Enabled"] = "true";
        f.ExtraSettings["EqProvisioning:Credential"] = credential;
        var ex = Assert.ThrowsAny<Exception>(() => f.CreateClient());
        Assert.Contains("EqProvisioning:Credential", ex.ToString());
        Assert.DoesNotContain("short-credential", ex.Message);
    }
}
