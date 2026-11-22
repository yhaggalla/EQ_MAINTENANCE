using System.Security.Claims;
using System.Text.Encodings.Web;
using Cict.EqMaintenance.Api.Endpoints;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// TEST-ONLY authentication. It lives in this test project and is registered only by <see cref="EqFactory"/> when asked; the runtime
/// host has no such handler (an architecture test enforces that). Headers are accepted only inside the in-memory test server.
/// </summary>
public sealed class TestHeaderAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "TestHeaders";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue("X-Test-Sub", out var sub)) return Task.FromResult(AuthenticateResult.NoResult());
        var claims = new List<Claim> { new("sub", sub.ToString()) };
        if (Request.Headers.TryGetValue("X-Test-Binding", out var binding)) claims.Add(new Claim(EqAuthentication.BindingClaim, binding.ToString()));
        // The browser CSRF digest the Portal token carries, so policy tests exercise unsafe methods through the real middleware.
        if (Request.Headers.TryGetValue("X-Test-Csrf-Digest", out var digest)) claims.Add(new Claim(CictEng.Auth.SharedAuthContract.CsrfDigestClaim, digest.ToString()));
        if (Request.Headers.TryGetValue("X-Test-Roles", out var roles))
            claims.AddRange(roles.ToString().Split(',', StringSplitOptions.RemoveEmptyEntries).Select(r => new Claim("role", r)));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, SchemeName));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(principal, SchemeName)));
    }
}

public sealed record TestUser(Guid Subject, Guid Binding, string[] Roles)
{
    public static TestUser New(params string[] roles) => new(Guid.NewGuid(), Guid.NewGuid(), roles);

    public CictEng.Auth.BrowserCsrfToken Csrf { get; } = CictEng.Auth.SharedBrowserRequestSecurity.CreateToken();

    public void Apply(HttpRequestMessage request)
    {
        request.Headers.Add("X-Test-Sub", Subject.ToString());
        request.Headers.Add("X-Test-Binding", Binding.ToString());
        request.Headers.Add("X-Test-Roles", string.Join(',', Roles));
        request.Headers.Add("X-Test-Csrf-Digest", CictEng.Auth.SharedBrowserRequestSecurity.EncodeDigest(Csrf.Digest));
        request.Headers.Add(CictEng.Auth.SharedAuthContract.CsrfHeaderName, Csrf.Token);
        request.Headers.Add("Origin", EqFactory.PortalOrigin);
    }
}

public sealed class TestSpaFiles(string root) : ISpaFiles
{
    public Microsoft.Extensions.FileProviders.IFileProvider Provider { get; } = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(root);
}

public sealed class FakeProfiles : IUserProfileReader
{
    private readonly List<UserProfile> _profiles = [];

    public UserProfile Add(TestUser user, bool active = true, string[]? profileRoles = null)
    {
        var p = new UserProfile
        {
            ProfileId = user.Binding, PortalSubjectId = user.Subject, UserName = "user." + user.Subject.ToString("N")[..6], NormalizedUserName = "USER." + user.Subject.ToString("N")[..6].ToUpperInvariant(),
            DisplayName = "Test User", IsActive = active, PortalStateHash = new string('a', 64),
            Roles = (profileRoles ?? user.Roles).Select(r => new UserProfileRole { ProfileId = user.Binding, RoleCode = r }).ToList(),
        };
        _profiles.Add(p);
        return p;
    }

    public Task<UserProfile?> FindBoundAsync(Guid profileId, Guid portalSubjectId, CancellationToken ct) =>
        Task.FromResult(_profiles.FirstOrDefault(p => p.ProfileId == profileId && p.PortalSubjectId == portalSubjectId));
}

public sealed class FakeOverrides : IAccessOverrideProvider
{
    private readonly Dictionary<(string, string), bool> _cells = [];
    public void Set(string role, string feature, bool on) => _cells[(role, feature)] = on;
    public Task<AccessOverrides> GetAsync(CancellationToken ct) => Task.FromResult(new AccessOverrides(2, new Dictionary<(string, string), bool>(_cells)));
}

/// <summary>Probe endpoints that stand in for the feature endpoints of P06+ so the policies can be exercised end to end.</summary>
public sealed class ProbeModule : IEndpointModule
{
    public void Map(IEndpointRouteBuilder app)
    {
        var g = app.MapGroup("/api/v1/_probe");
        g.MapGet("/fleet", () => "ok").RequireFeature(EqFeatures.EqFleetView);
        g.MapGet("/jobs", () => "ok").RequireFeature(EqFeatures.EqJobsView);
        g.MapPost("/work", () => "ok").RequireFeature(EqFeatures.EqWork);
        g.MapPut("/work", () => "ok").RequireFeature(EqFeatures.EqWork);
        g.MapDelete("/work", () => "ok").RequireFeature(EqFeatures.EqWork);
        g.MapPatch("/work", () => "ok").RequireFeature(EqFeatures.EqWork);
        g.MapPost("/fac-work", () => "ok").RequireFeature(EqFeatures.FacWork);
        g.MapGet("/admin", () => "ok").RequireFeature(EqFeatures.AdminAccess);
        g.MapGet("/export", () => "ok").RequireFeature(EqFeatures.ExportExcel, EqFeatures.EqFleetView);
        g.MapGet("/any", () => "ok").RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.EqWork, EqFeatures.FacWork));
        g.MapGet("/unknown-feature", () => "ok").RequireAuthorization(EqPolicies.Feature("eq.invented"));
        g.MapGet("/nopolicy", () => "ok"); // no policy at all: the fallback must deny
    }
}

public sealed class EqFactory : WebApplicationFactory<Program>
{
    public const string PortalOrigin = "https://portal.test";
    public const string Issuer = PortalOrigin + "/auth";

    public bool UseTestAuth { get; init; }
    /// <summary>Registers the probe endpoints without test authentication (for the real shared-cookie tests).</summary>
    public bool UseProbes { get; init; }
    /// <summary>When set, the real CictEng.Auth scheme trusts this key through the library's own JWKS manager (no network).</summary>
    public SharedAuthTokens? Tokens { get; init; }
    public bool UseRealProfiles { get; init; }
    /// <summary>P06: keep the host's database-backed Access matrix (SqlAccessOverrideProvider) instead of the in-memory fake.</summary>
    public bool UseRealAccessMatrix { get; init; }
    public string? ConnectionString { get; init; } = "Server=(localdb)\\MSSQLLocalDB;Database=EqMaintenanceDisposable_Unused;Integrated Security=true;TrustServerCertificate=true";
    public string? StorageRoot { get; init; }
    public string Environment { get; init; } = "Testing";
    public Dictionary<string, string?> ExtraSettings { get; } = [];
    /// <summary>P07: test-only service replacements (for example the completion fault injector of JOB08/SP02).</summary>
    public Action<IServiceCollection>? ExtraServices { get; init; }

    public FakeProfiles Profiles { get; } = new();
    public FakeOverrides Overrides { get; } = new();
    public string WebRoot { get; } = Directory.CreateTempSubdirectory("eq-webroot-").FullName;
    public string OwnedStorageRoot { get; } = Directory.CreateTempSubdirectory("eq-storage-").FullName;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        File.WriteAllText(Path.Combine(WebRoot, "index.html"), "<!doctype html><html><head><title>EQ</title></head><body><div id=\"root\"></div><script type=\"module\" src=\"/eq-maintenance/assets/app.js\"></script></body></html>");
        Directory.CreateDirectory(Path.Combine(WebRoot, "assets"));
        File.WriteAllText(Path.Combine(WebRoot, "assets", "app.js"), "console.log('eq');");
        File.WriteAllText(Path.Combine(WebRoot, "assets", "app.css"), "body{}");

        builder.UseEnvironment(Environment);
        builder.UseSetting("ConnectionStrings:EqMaintenance", ConnectionString ?? "");
        builder.UseSetting("EqStorage:RootPath", StorageRoot ?? OwnedStorageRoot);
        builder.UseSetting("EqHost:CanonicalOrigin", PortalOrigin);
        builder.UseSetting("SharedAuth:Issuer", Issuer);
        builder.UseSetting("SharedAuth:Audience", "urn:cict-eng:eq-maintenance");
        builder.UseSetting("SharedAuth:JwksAddress", Issuer + "/.well-known/jwks.json");
        builder.UseSetting("SharedAuth:AccessCookieName", "__Host-CictEng.Access");
        builder.UseSetting("SharedAuth:AllowInsecureHttpForDevelopment", "false");
        foreach (var (k, v) in ExtraSettings) builder.UseSetting(k, v);

        builder.ConfigureTestServices(services =>
        {
            if (!UseRealProfiles)
            {
                services.AddSingleton<IUserProfileReader>(Profiles);
                services.AddScoped<IUserProfileReader>(_ => Profiles);
            }
            if (!UseRealAccessMatrix) services.AddSingleton<IAccessOverrideProvider>(Overrides);
            services.AddSingleton<ISpaFiles>(new TestSpaFiles(WebRoot));
            if (Tokens is not null)
            {
                var tokens = Tokens;
                services.PostConfigure<Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerOptions>(EqAuthentication.Scheme, o =>
                    o.ConfigurationManager = new CictEng.Auth.DirectJwksConfigurationManager(Issuer + "/.well-known/jwks.json", tokens.Jwks));
            }
            if (UseProbes && !UseTestAuth) services.AddSingleton<IEndpointModule, ProbeModule>();
            if (UseTestAuth)
            {
                services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, TestHeaderAuthHandler>(TestHeaderAuthHandler.SchemeName, _ => { });
                services.PostConfigure<AuthenticationOptions>(o =>
                {
                    o.DefaultScheme = TestHeaderAuthHandler.SchemeName;
                    o.DefaultAuthenticateScheme = TestHeaderAuthHandler.SchemeName;
                    o.DefaultChallengeScheme = TestHeaderAuthHandler.SchemeName;
                    o.DefaultForbidScheme = TestHeaderAuthHandler.SchemeName;
                });
                services.AddSingleton<IEndpointModule, ProbeModule>();
            }
            ExtraServices?.Invoke(services);
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        foreach (var d in new[] { WebRoot, OwnedStorageRoot })
            try { Directory.Delete(d, true); } catch (IOException) { }
    }
}

public static class Http
{
    public static HttpRequestMessage Req(HttpMethod method, string path, TestUser? user = null, string? accept = null)
    {
        var r = new HttpRequestMessage(method, path);
        if (accept is not null) r.Headers.TryAddWithoutValidation("Accept", accept);
        user?.Apply(r);
        return r;
    }

    public static async Task<(int Status, string Code, string Body)> ProblemAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        var code = "";
        if (response.Content.Headers.ContentType?.MediaType == "application/problem+json")
            code = System.Text.Json.JsonDocument.Parse(body).RootElement.GetProperty("code").GetString() ?? "";
        return ((int)response.StatusCode, code, body);
    }
}
