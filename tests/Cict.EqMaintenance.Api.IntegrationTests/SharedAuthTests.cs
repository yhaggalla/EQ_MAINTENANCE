using System.Net;
using System.Text.Json;
using CictEng.Auth;
using Cict.EqMaintenance.Domain.Access;
using Microsoft.IdentityModel.Tokens;
using Xunit;
using static Cict.EqMaintenance.Api.IntegrationTests.CookieHttp;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// P05: the real CictEng.Auth 0.3.0 cookie scheme inside the ASP.NET Core 10 host (D-03, PI-3), with the library's own JWKS
/// manager. Covers wrong audience, unknown roles, malformed tokens, two credentials, password-change, the bound-profile check
/// (missing binding, subject mismatch, inactive profile, role mismatch) and browser CSRF/Origin (AUTH02, AUTH05, AUTH06).
/// </summary>
public sealed class SharedAuthTests : IDisposable
{
    private const string Session = "/eq-maintenance/api/v1/session";
    private const string Work = "/eq-maintenance/api/v1/_probe/work";
    private readonly SharedAuthTokens _tokens = new();
    private readonly EqFactory _factory;
    private readonly HttpClient _client;

    public SharedAuthTests()
    {
        _factory = new EqFactory { Tokens = _tokens, UseProbes = true };
        _client = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = false, AllowAutoRedirect = false });
    }

    public void Dispose()
    {
        _client.Dispose();
        _factory.Dispose();
        _tokens.Dispose();
    }

    private (TestUser User, SharedAuthTokens.Session Session) Bound(params string[] roles)
    {
        var user = TestUser.New(roles);
        _factory.Profiles.Add(user);
        return (user, _tokens.Issue(user.Subject, user.Binding, roles));
    }

    private async Task<(int Status, string Code)> SendAsync(HttpRequestMessage request)
    {
        using var r = await _client.SendAsync(request);
        var (status, code, _) = await Http.ProblemAsync(r);
        return (status, code);
    }

    [Fact]
    public async Task A_valid_portal_cookie_for_a_bound_profile_opens_the_session_with_only_eq_roles()
    {
        var user = TestUser.New(EqRoles.EqTeam, EqRoles.FacTeam);
        _factory.Profiles.Add(user);
        var session = _tokens.Issue(user.Subject, user.Binding, [EqRoles.EqTeam, EqRoles.FacTeam, "portal:admin", "umms:requester"],
            ["urn:cict-eng:portal", "urn:cict-eng:umms", SharedAuthTokens.EqAudience]);

        using var r = await _client.SendAsync(Req(HttpMethod.Get, Session, session));
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        using var doc = JsonDocument.Parse(await r.Content.ReadAsStringAsync());
        Assert.Equal([EqRoles.EqTeam, EqRoles.FacTeam], doc.RootElement.GetProperty("roles").EnumerateArray().Select(e => e.GetString()));
        Assert.Equal(user.Binding.ToString("D"), doc.RootElement.GetProperty("profile").GetProperty("profileId").GetString());
        Assert.Equal("no-store", r.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Without_a_cookie_with_only_a_bearer_header_or_with_both_credentials_there_is_no_session()
    {
        var (_, session) = Bound(EqRoles.Admin);
        Assert.Equal((401, "unauthenticated"), await SendAsync(Req(HttpMethod.Get, Session)));

        var bearerOnly = Req(HttpMethod.Get, Session);
        bearerOnly.Headers.TryAddWithoutValidation("Authorization", "Bearer " + session.Token);
        Assert.Equal((401, "unauthenticated"), await SendAsync(bearerOnly));

        var both = Req(HttpMethod.Get, Session, session);
        both.Headers.TryAddWithoutValidation("Authorization", "Bearer " + session.Token);
        Assert.Equal((401, "unauthenticated"), await SendAsync(both));
    }

    [Fact]
    public async Task Wrong_or_missing_eq_audience_and_unregistered_audiences_or_roles_are_401()
    {
        var user = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(user);
        var cases = new (string Name, SharedAuthTokens.Session Token)[]
        {
            ("portal only", _tokens.Issue(user.Subject, user.Binding, [], ["urn:cict-eng:portal"])),
            ("other app audience", _tokens.Issue(user.Subject, user.Binding, ["umms:requester"], ["urn:cict-eng:portal", "urn:cict-eng:umms"])),
            ("eq role without eq audience", _tokens.Issue(user.Subject, user.Binding, [EqRoles.EqTeam], ["urn:cict-eng:portal"])),
            ("unregistered audience", _tokens.Issue(user.Subject, user.Binding, [EqRoles.EqTeam], ["urn:cict-eng:portal", SharedAuthTokens.EqAudience, "urn:cict-eng:unknown"])),
            ("unregistered eq role", _tokens.Issue(user.Subject, user.Binding, [EqRoles.EqTeam, "eq-maintenance:superuser"])),
            ("near-miss eq role", _tokens.Issue(user.Subject, user.Binding, ["eq-maintenance:fac"])),
        };
        foreach (var (name, token) in cases)
            Assert.True((401, "unauthenticated") == await SendAsync(Req(HttpMethod.Get, Session, token)), name);
    }

    [Fact]
    public async Task Malformed_expired_foreign_or_downgraded_tokens_are_401()
    {
        var user = TestUser.New(EqRoles.Admin);
        _factory.Profiles.Add(user);
        var roles = new[] { EqRoles.Admin };
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var hmac = new SymmetricSecurityKey(new byte[32]) { KeyId = "p05-test-key" };
        var valid = _tokens.Issue(user.Subject, user.Binding, roles).Token;
        var cases = new (string Name, string Token)[]
        {
            ("garbage", "not-a-jwt"),
            ("truncated", valid[..^10]),
            ("unsigned", string.Join('.', valid.Split('.')[..2]) + "."),
            ("tampered payload", Tamper(valid)),
            ("expired", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => { p["iat"] = now - 900; p["nbf"] = now - 900; p["exp"] = now - 600; }).Token),
            ("overlong", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p["exp"] = now + 3600).Token),
            ("wrong issuer", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p["iss"] = "https://evil.test/auth").Token),
            ("untrusted key", _tokens.Issue(user.Subject, user.Binding, roles, key: _tokens.UntrustedKey).Token),
            ("weak key", _tokens.Issue(user.Subject, user.Binding, roles, key: _tokens.WeakKey).Token),
            ("HS256", _tokens.Issue(user.Subject, user.Binding, roles, key: hmac, algorithm: SecurityAlgorithms.HmacSha256).Token),
            ("wrong typ", _tokens.Issue(user.Subject, user.Binding, roles, tokenType: "JWT").Token),
            ("missing csrf digest", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p.Remove(SharedAuthContract.CsrfDigestClaim)).Token),
            ("upper-case subject", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p["sub"] = user.Subject.ToString("D").ToUpperInvariant()).Token),
            ("duplicate role", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p[SharedAuthContract.RolesClaim] = new[] { EqRoles.Admin, EqRoles.Admin }).Token),
            ("password flag as text", _tokens.Issue(user.Subject, user.Binding, roles, mutate: p => p[SharedAuthContract.PasswordChangeRequiredClaim] = "false").Token),
        };
        foreach (var (name, token) in cases)
        {
            var req = new HttpRequestMessage(HttpMethod.Get, Session);
            req.Headers.TryAddWithoutValidation("Cookie", $"{SharedAuthTokens.CookieName}={token}");
            Assert.True((401, "unauthenticated") == await SendAsync(req), name);
        }
    }

    [Fact]
    public async Task A_pending_password_change_is_no_eq_session_even_if_a_token_carried_the_eq_audience()
    {
        var user = TestUser.New(EqRoles.Admin);
        _factory.Profiles.Add(user);
        var token = _tokens.Issue(user.Subject, user.Binding, [EqRoles.Admin], mutate: p => p[SharedAuthContract.PasswordChangeRequiredClaim] = true);
        Assert.Equal((401, "unauthenticated"), await SendAsync(Req(HttpMethod.Get, Session, token)));
    }

    [Fact]
    public async Task The_wrong_cookie_name_for_the_transport_is_ignored()
    {
        var (_, session) = Bound(EqRoles.Admin);
        var req = new HttpRequestMessage(HttpMethod.Get, Session);
        req.Headers.TryAddWithoutValidation("Cookie", $"{SharedAuthContract.AccessCookieName}={session.Token}");
        Assert.Equal((401, "unauthenticated"), await SendAsync(req));
    }

    [Fact]
    public async Task Profile_binding_problems_are_403_access_not_ready()
    {
        var user = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(user);
        var other = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(other);
        var inactive = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(inactive, active: false);
        var mismatched = TestUser.New(EqRoles.EqTeam);
        _factory.Profiles.Add(mismatched, profileRoles: [EqRoles.FacTeam]);

        var cases = new (string Name, SharedAuthTokens.Session Token)[]
        {
            ("no app role", _tokens.Issue(user.Subject, user.Binding, [])),
            ("missing binding claim", _tokens.Issue(user.Subject, null, [EqRoles.EqTeam])),
            ("another profile's binding", _tokens.Issue(user.Subject, other.Binding, [EqRoles.EqTeam])),
            ("subject mismatch", _tokens.Issue(other.Subject, user.Binding, [EqRoles.EqTeam])),
            ("never provisioned", _tokens.Issue(Guid.NewGuid(), Guid.NewGuid(), [EqRoles.EqTeam])),
            ("upper-case binding", _tokens.Issue(user.Subject, null, [EqRoles.EqTeam], mutate: p => p[SharedAuthContract.EqMaintenanceLocalUserIdClaim] = user.Binding.ToString("D").ToUpperInvariant())),
            ("deactivated profile", _tokens.Issue(inactive.Subject, inactive.Binding, [EqRoles.EqTeam])),
            ("stale roles (token eq-team, profile fac-team)", _tokens.Issue(mismatched.Subject, mismatched.Binding, [EqRoles.EqTeam])),
            ("extra role in token", _tokens.Issue(user.Subject, user.Binding, [EqRoles.EqTeam, EqRoles.Admin])),
        };
        foreach (var (name, token) in cases)
        {
            Assert.True((403, "access_not_ready") == await SendAsync(Req(HttpMethod.Get, Session, token)), name);
            Assert.True((403, "access_not_ready") == await SendAsync(Req(HttpMethod.Post, Work, token, csrf: true)), name + " (write)");
        }
    }

    [Fact]
    public async Task Unsafe_requests_need_the_canonical_origin_and_the_session_csrf_value()
    {
        var (_, session) = Bound(EqRoles.EqTeam);
        var otherSession = _tokens.Issue(Guid.NewGuid(), Guid.NewGuid(), [EqRoles.EqTeam]);
        var cases = new (string Name, HttpRequestMessage Request)[]
        {
            ("no csrf header", Req(HttpMethod.Post, Work, session)),
            ("empty csrf header", Req(HttpMethod.Post, Work, session, csrf: true, csrfValue: "")),
            ("csrf of another session", Req(HttpMethod.Post, Work, session, csrf: true, csrfValue: otherSession.Csrf)),
            ("csrf not base64url", Req(HttpMethod.Post, Work, session, csrf: true, csrfValue: "%%%")),
            ("cross-origin", Req(HttpMethod.Post, Work, session, csrf: true, origin: "https://evil.test")),
            ("other port", Req(HttpMethod.Post, Work, session, csrf: true, origin: "https://portal.test:8443")),
            ("downgraded scheme", Req(HttpMethod.Post, Work, session, csrf: true, origin: "http://portal.test")),
            ("no origin or referer", Req(HttpMethod.Post, Work, session, csrf: true, origin: null)),
            ("null origin", Req(HttpMethod.Post, Work, session, csrf: true, origin: "null")),
            ("PUT without csrf", Req(HttpMethod.Put, Work, session)),
            ("PATCH without csrf", Req(HttpMethod.Patch, Work, session)),
            ("DELETE without csrf", Req(HttpMethod.Delete, Work, session)),
            ("unsafe to an unknown api route", Req(HttpMethod.Post, "/eq-maintenance/api/v1/not-a-route", session)),
            ("unsafe to a page route", Req(HttpMethod.Post, "/eq-maintenance/eq/fleet", session)),
        };
        foreach (var (name, request) in cases)
        {
            using var r = await _client.SendAsync(request);
            var (status, code, _) = await Http.ProblemAsync(r);
            Assert.True(status == 403 && code == "csrf_invalid", $"{name}: {status} {code}");
            Assert.True(r.Headers.TryGetValues(SharedAuthContract.CsrfInvalidResponseHeaderName, out var v) && v.Single() == "true", name);
        }

        using var ok = await _client.SendAsync(Req(HttpMethod.Post, Work, session, csrf: true));
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var viaReferer = Req(HttpMethod.Post, Work, session, csrf: true, origin: null);
        viaReferer.Headers.Referrer = new Uri(EqFactory.PortalOrigin + "/eq-maintenance/eq/fleet");
        using var refererOk = await _client.SendAsync(viaReferer);
        Assert.Equal(HttpStatusCode.OK, refererOk.StatusCode);
        // Safe methods never need the CSRF value.
        using var get = await _client.SendAsync(Req(HttpMethod.Get, Session, session, origin: null));
        Assert.Equal(HttpStatusCode.OK, get.StatusCode);
    }

    [Fact]
    public async Task Management_and_fac_team_writes_are_refused_by_the_server_even_with_a_valid_csrf()
    {
        var (_, management) = Bound(EqRoles.Management);
        var (_, fac) = Bound(EqRoles.FacTeam);
        var (_, eqTeam) = Bound(EqRoles.EqTeam);
        Assert.Equal((403, "forbidden_role"), await SendAsync(Req(HttpMethod.Post, Work, management, csrf: true)));
        Assert.Equal((403, "forbidden_role"), await SendAsync(Req(HttpMethod.Post, "/eq-maintenance/api/v1/_probe/fac-work", management, csrf: true)));
        Assert.Equal((403, "forbidden_role"), await SendAsync(Req(HttpMethod.Post, Work, fac, csrf: true)));
        Assert.Equal((403, "forbidden_role"), await SendAsync(Req(HttpMethod.Post, "/eq-maintenance/api/v1/_probe/fac-work", eqTeam, csrf: true)));
        Assert.Equal((403, "forbidden_role"), await SendAsync(Req(HttpMethod.Get, "/eq-maintenance/api/v1/_probe/admin", eqTeam)));
        using var facOk = await _client.SendAsync(Req(HttpMethod.Post, "/eq-maintenance/api/v1/_probe/fac-work", fac, csrf: true));
        Assert.Equal(HttpStatusCode.OK, facOk.StatusCode);
    }

    [Fact]
    public async Task Deep_links_still_return_the_shell_and_never_need_a_session()
    {
        var req = new HttpRequestMessage(HttpMethod.Get, "/eq-maintenance/eq/equipment/0b6e3c1e-6a43-4f0e-9d1c-2c9f6fd0a111?mode=technical");
        req.Headers.TryAddWithoutValidation("Accept", "text/html");
        using var r = await _client.SendAsync(req);
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Contains("<div id=\"root\">", await r.Content.ReadAsStringAsync());
    }

    private static string Tamper(string token)
    {
        var parts = token.Split('.');
        var payload = Base64UrlEncoder.Decode(parts[1]).Replace("\"eq-maintenance:admin\"", "\"eq-maintenance:management\"", StringComparison.Ordinal);
        return $"{parts[0]}.{Base64UrlEncoder.Encode(payload)}.{parts[2]}";
    }
}
