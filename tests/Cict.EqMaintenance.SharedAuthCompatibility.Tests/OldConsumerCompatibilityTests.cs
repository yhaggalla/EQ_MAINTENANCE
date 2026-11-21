using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using CictEng.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace Cict.EqMaintenance.SharedAuthCompatibility.Tests;

/// <summary>
/// What a consumer still on CictEng.Auth 0.2.1 does with tokens from the 0.3.0 issuer. The token header and payload mirror
/// Identity's IdentityAccessTokenService field by field. RC-1 proves why the registry must stay disabled until every validating
/// consumer runs 0.3.0 (gate G1); RC-2/RC-3 prove that while the EQ application is disabled (no EQ claims) nothing changes.
/// </summary>
public sealed class OldConsumerCompatibilityTests : IDisposable
{
    private const string Issuer = "https://portal.test/auth";
    private const string Eq = "urn:cict-eng:eq-maintenance";
    private readonly RSA _rsa = RSA.Create(3072);

    public static TheoryData<string, string> Consumers => new()
    {
        { "urn:cict-eng:portal", "portal:admin" },
        { "urn:cict-eng:umms", "umms:requester" },
        { "urn:cict-eng:payprep", "payprep:buyer" },
        { "urn:cict-eng:safety", "safety:viewer" },
    };

    [Fact]
    public void The_package_under_test_is_the_0_2_1_contract_without_eq()
    {
        Assert.Equal(new Version(0, 2, 1, 0), typeof(SharedAuthContract).Assembly.GetName().Version);
        Assert.Equal(4, SharedAuthContract.Audiences.Count);
        Assert.Equal(19, SharedAuthContract.RoleCodes.Count);
        Assert.DoesNotContain(Eq, SharedAuthContract.Audiences);
        Assert.DoesNotContain(SharedAuthContract.RoleCodes, r => r.StartsWith("eq-maintenance:", StringComparison.Ordinal));
    }

    [Theory]
    [MemberData(nameof(Consumers))]
    public async Task RC1_an_old_consumer_rejects_the_whole_token_of_a_user_holding_an_eq_role(string audience, string ownRole)
    {
        var token = Token([audience, "urn:cict-eng:portal", Eq], [ownRole, "eq-maintenance:eq-team"], eqBinding: true);
        var result = await AuthenticateAsync(audience, token);
        Assert.False(result.Succeeded, "An EQ-bearing token must be rejected by a 0.2.1 consumer; rollout gate G1 depends on it.");
    }

    [Theory]
    [MemberData(nameof(Consumers))]
    public async Task RC1_even_an_eq_audience_without_an_eq_role_is_rejected_by_an_old_consumer(string audience, string ownRole)
    {
        var token = Token([audience, "urn:cict-eng:portal", Eq], [ownRole], eqBinding: true);
        Assert.False((await AuthenticateAsync(audience, token)).Succeeded);
    }

    [Theory]
    [MemberData(nameof(Consumers))]
    public async Task RC2_RC3_a_token_without_eq_claims_is_accepted_exactly_as_today(string audience, string ownRole)
    {
        // RC-2: user without EQ grants. RC-3: user with EQ grants and a Ready projection while eq-maintenance is DISABLED: the
        // issuer emits no EQ audience, role or binding (proven in the Portal's EqMaintenancePortalOnboardingTests), so the token
        // has this same shape.
        string[] roles = audience == "urn:cict-eng:portal" ? [ownRole] : [ownRole, "portal:admin"];
        var token = Token([audience, "urn:cict-eng:portal"], roles, eqBinding: false);
        var result = await AuthenticateAsync(audience, token);
        Assert.True(result.Succeeded, result.Failure?.ToString());
        Assert.Equal([ownRole], result.Principal!.FindAll(ClaimTypes.Role).Select(c => c.Value));
    }

    [Fact]
    public void RC13_an_eq_host_built_on_0_2_1_cannot_start()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(Settings(Eq)).Build();
        var ex = Assert.Throws<InvalidOperationException>(() => new ServiceCollection().AddCictEngSharedJwtValidation(config));
        Assert.Contains("registered CICT Engineering audience", ex.Message, StringComparison.Ordinal);
    }

    private static Dictionary<string, string?> Settings(string audience) => new()
    {
        ["SharedAuth:Issuer"] = Issuer,
        ["SharedAuth:Audience"] = audience,
        ["SharedAuth:JwksAddress"] = Issuer + "/.well-known/jwks.json",
        ["SharedAuth:AccessCookieName"] = SharedAuthContract.ProductionAccessCookieName,
        ["SharedAuth:AllowInsecureHttpForDevelopment"] = "false",
    };

    private async Task<AuthenticateResult> AuthenticateAsync(string audience, string token)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddCictEngSharedJwtValidation(new ConfigurationBuilder().AddInMemoryCollection(Settings(audience)).Build());
        await using var provider = services.BuildServiceProvider();
        var options = provider.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>().Get(SharedAuthContract.AuthenticationScheme);
        var configuration = new OpenIdConnectConfiguration();
        configuration.SigningKeys.Add(new RsaSecurityKey(_rsa) { KeyId = "issuer-key" });
        options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
        var context = new DefaultHttpContext { RequestServices = provider };
        context.Request.Headers.Cookie = $"{SharedAuthContract.ProductionAccessCookieName}={token}";
        return await context.AuthenticateAsync(SharedAuthContract.AuthenticationScheme);
    }

    private string Token(string[] audiences, string[] roles, bool eqBinding)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var payload = new JwtPayload
        {
            ["iss"] = Issuer,
            ["sub"] = Guid.NewGuid().ToString("D"),
            ["sid"] = Guid.NewGuid().ToString("D"),
            ["jti"] = Guid.NewGuid().ToString("N"),
            ["iat"] = now,
            ["nbf"] = now,
            ["exp"] = now + 300,
            [SharedAuthContract.TokenVersionClaim] = 1,
            [SharedAuthContract.SecurityVersionClaim] = 1,
            ["preferred_username"] = "synthetic.user",
            ["name"] = "Synthetic User",
            ["auth_time"] = now - 5,
            [SharedAuthContract.PasswordChangeRequiredClaim] = false,
            [SharedAuthContract.CsrfDigestClaim] = Base64UrlEncoder.Encode(SHA256.HashData(RandomNumberGenerator.GetBytes(32))),
            ["aud"] = audiences.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray(),
            [SharedAuthContract.RolesClaim] = roles.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray(),
            [SharedAuthContract.PermissionsClaim] = Array.Empty<string>(),
            ["amr"] = new[] { "pwd" },
        };
        if (eqBinding) payload["cict:binding:eq-maintenance:local_user_id"] = Guid.NewGuid().ToString("D");
        var header = new JwtHeader(new SigningCredentials(new RsaSecurityKey(_rsa) { KeyId = "issuer-key" }, SharedAuthContract.Algorithm))
        {
            ["typ"] = SharedAuthContract.TokenType,
        };
        return new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(header, payload));
    }

    public void Dispose() => _rsa.Dispose();
}
