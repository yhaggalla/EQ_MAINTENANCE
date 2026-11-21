using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using CictEng.Auth;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Tokens;

namespace Cict.EqMaintenance.Api.IntegrationTests;

/// <summary>
/// TEST-ONLY issuer stand-in. Signs RS256 access tokens whose header and payload mirror Identity's
/// <c>IdentityAccessTokenService</c> field by field, and serves the public key as a direct JWKS document to the library's own
/// <see cref="DirectJwksConfigurationManager"/> (no network). Nothing here exists in the runtime host.
/// </summary>
public sealed class SharedAuthTokens : IDisposable
{
    public const string CookieName = "__Host-CictEng.Access";
    public const string EqAudience = "urn:cict-eng:eq-maintenance";

    private readonly RSA _rsa = RSA.Create(3072);
    private readonly RSA _otherRsa = RSA.Create(3072);
    private readonly RSA _weakRsa = RSA.Create(2048);

    public SharedAuthTokens()
    {
        Key = new RsaSecurityKey(_rsa) { KeyId = "p05-test-key" };
        var p = _rsa.ExportParameters(false);
        Jwks = new StaticDocumentRetriever(
            $$"""{"keys":[{"kty":"RSA","use":"sig","alg":"RS256","kid":"{{Key.KeyId}}","n":"{{Base64UrlEncoder.Encode(p.Modulus)}}","e":"{{Base64UrlEncoder.Encode(p.Exponent)}}"}]}""");
    }

    public RsaSecurityKey Key { get; }
    public IDocumentRetriever Jwks { get; }
    public RsaSecurityKey UntrustedKey => new(_otherRsa) { KeyId = "p05-test-key" };
    public RsaSecurityKey WeakKey => new(_weakRsa) { KeyId = "p05-test-key" };

    /// <summary>A browser session: the signed cookie value plus the raw CSRF token whose digest the token carries.</summary>
    public sealed record Session(string Token, string Csrf);

    public Session Issue(
        Guid subject,
        Guid? binding,
        IEnumerable<string> roles,
        IEnumerable<string>? audiences = null,
        Action<Dictionary<string, object>>? mutate = null,
        SecurityKey? key = null,
        string algorithm = SharedAuthContract.Algorithm,
        string tokenType = SharedAuthContract.TokenType)
    {
        var csrf = SharedBrowserRequestSecurity.CreateToken();
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var payload = new Dictionary<string, object>(StringComparer.Ordinal)
        {
            ["iss"] = EqFactory.Issuer,
            ["sub"] = subject.ToString("D"),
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
            [SharedAuthContract.CsrfDigestClaim] = SharedBrowserRequestSecurity.EncodeDigest(csrf.Digest),
            ["aud"] = (audiences ?? ["urn:cict-eng:portal", EqAudience]).Order(StringComparer.Ordinal).ToArray(),
            [SharedAuthContract.RolesClaim] = roles.Order(StringComparer.Ordinal).ToArray(),
            [SharedAuthContract.PermissionsClaim] = Array.Empty<string>(),
            ["amr"] = new[] { "pwd" },
        };
        if (binding is Guid b) payload[SharedAuthContract.EqMaintenanceLocalUserIdClaim] = b.ToString("D");
        mutate?.Invoke(payload);

        var header = new JwtHeader(new SigningCredentials(key ?? Key, algorithm)) { ["typ"] = tokenType };
        var jwtPayload = new JwtPayload();
        foreach (var (k, v) in payload) jwtPayload[k] = v;
        return new Session(new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(header, jwtPayload)), csrf.Token);
    }

    public void Dispose()
    {
        _rsa.Dispose();
        _otherRsa.Dispose();
        _weakRsa.Dispose();
    }

    private sealed class StaticDocumentRetriever(string document) : IDocumentRetriever
    {
        public Task<string> GetDocumentAsync(string address, CancellationToken cancel) => Task.FromResult(document);
    }
}

public static class CookieHttp
{
    public static HttpRequestMessage Req(HttpMethod method, string path, SharedAuthTokens.Session? session = null,
        bool csrf = false, string? origin = EqFactory.PortalOrigin, string? csrfValue = null)
    {
        var r = new HttpRequestMessage(method, path);
        if (session is not null) r.Headers.TryAddWithoutValidation("Cookie", $"{SharedAuthTokens.CookieName}={session.Token}");
        if (csrf && session is not null) r.Headers.TryAddWithoutValidation(SharedAuthContract.CsrfHeaderName, csrfValue ?? session.Csrf);
        if (origin is not null) r.Headers.TryAddWithoutValidation("Origin", origin);
        return r;
    }
}
