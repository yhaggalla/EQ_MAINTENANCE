using System.Security.Claims;
using System.Text.Json;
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
/// Optional live check for the P05 local run: real access tokens issued by the updated Identity (0.3.0) to synthetic users are
/// validated by the OLD 0.2.1 validator configured as the Portal audience consumer, with the issuer's real JWKS. Runs only when
/// EQ_P05_LIVE_TOKENS names the runtime file written by tools/p05/walkthrough.mjs (tokens live 5 minutes and are never printed).
/// </summary>
public sealed class LiveIssuerTokenTests
{
    private static JsonElement? Live()
    {
        var file = Environment.GetEnvironmentVariable("EQ_P05_LIVE_TOKENS");
        if (string.IsNullOrWhiteSpace(file) || !File.Exists(file)) return null;
        return JsonDocument.Parse(File.ReadAllText(file)).RootElement.Clone();
    }

    [Fact]
    public async Task Real_issuer_tokens_against_the_0_2_1_portal_validator()
    {
        var live = Live();
        if (live is null) Assert.Skip("EQ_P05_LIVE_TOKENS is not set (only the P05 local run provides real issuer tokens).");
        var issuer = live.Value.GetProperty("issuer").GetString()!;
        var jwks = new JsonWebKeySet(live.Value.GetProperty("jwks").GetString()!);

        var eqBearing = await AuthenticateAsync(issuer, jwks, live.Value.GetProperty("eqBearing").GetString()!);
        Assert.False(eqBearing.Succeeded, "RC-1 live: a 0.2.1 consumer must reject a real EQ-bearing token from the 0.3.0 issuer.");
        Assert.Contains("audience", eqBearing.Failure!.ToString(), StringComparison.OrdinalIgnoreCase);

        var noEq = await AuthenticateAsync(issuer, jwks, live.Value.GetProperty("noEq").GetString()!);
        Assert.True(noEq.Succeeded, "RC-2 live: a real token without EQ claims must still validate on 0.2.1. " + noEq.Failure);
        Assert.DoesNotContain(noEq.Principal!.FindAll(ClaimTypes.Role), c => c.Value.StartsWith("eq-maintenance:", StringComparison.Ordinal));
    }

    private static async Task<AuthenticateResult> AuthenticateAsync(string issuer, JsonWebKeySet jwks, string token)
    {
        var settings = new Dictionary<string, string?>
        {
            ["SharedAuth:Issuer"] = issuer,
            ["SharedAuth:Audience"] = "urn:cict-eng:portal",
            ["SharedAuth:JwksAddress"] = issuer + "/.well-known/jwks.json",
            ["SharedAuth:AccessCookieName"] = SharedAuthContract.AccessCookieName,
            ["SharedAuth:AllowInsecureHttpForDevelopment"] = "true",
        };
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddCictEngSharedJwtValidation(new ConfigurationBuilder().AddInMemoryCollection(settings).Build());
        await using var provider = services.BuildServiceProvider();
        var options = provider.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>().Get(SharedAuthContract.AuthenticationScheme);
        var configuration = new OpenIdConnectConfiguration();
        foreach (var key in jwks.GetSigningKeys()) configuration.SigningKeys.Add(key);
        options.ConfigurationManager = new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
        var context = new DefaultHttpContext { RequestServices = provider };
        context.Request.Headers.Cookie = $"{SharedAuthContract.AccessCookieName}={token}";
        return await context.AuthenticateAsync(SharedAuthContract.AuthenticationScheme);
    }
}
