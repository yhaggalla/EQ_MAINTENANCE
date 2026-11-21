using System.Security.Cryptography;
using System.Text;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using CictEng.Auth;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.Security;

/// <summary>
/// Portal browser-request contract for every unsafe method that carries a session (API_CONTRACT s1.2, AUTH06): the request
/// must come from the canonical origin (Origin, else Referer) and carry <c>X-CICT-CSRF</c> whose SHA-256 equals the token's
/// <c>cict:csrf_digest</c>. Failure is 403 <c>csrf_invalid</c> with <c>X-CICT-CSRF-Invalid: true</c>, before any endpoint runs.
/// Applies to every path, not only /api, so no spelling of a route can opt out. Only the server-to-server provisioning route is
/// exempt; it accepts no session and has its own credential filter. There is no development bypass.
/// </summary>
public sealed class BrowserRequestSecurityMiddleware(RequestDelegate next)
{
    public static readonly PathString ProvisioningPath = "/internal/provisioning";

    public async Task InvokeAsync(HttpContext context, IOptions<EqHostOptions> host)
    {
        if (context.User.Identity?.IsAuthenticated == true
            && SharedBrowserRequestSecurity.IsUnsafeMethod(context.Request.Method)
            && !context.Request.Path.StartsWithSegments(ProvisioningPath, StringComparison.OrdinalIgnoreCase)
            && (!SharedBrowserRequestSecurity.HasCanonicalBrowserOrigin(context.Request, host.Value.CanonicalOrigin)
                || !SharedBrowserRequestSecurity.HasValidCsrfToken(context.User, context.Request.Headers[SharedAuthContract.CsrfHeaderName].ToString())))
        {
            await ProblemWriter.WriteAsync(context, StatusCodes.Status403Forbidden, "csrf_invalid", "The browser request could not be verified.",
                new Dictionary<string, string> { [SharedAuthContract.CsrfInvalidResponseHeaderName] = "true" });
            return;
        }

        await next(context);
    }
}

/// <summary>
/// Service credential for the provisioning route (policy <c>ProvisioningCredential</c>, API_CONTRACT s2). Fixed-time comparison
/// of SHA-256 digests, so neither content nor length leaks through timing. A missing or wrong credential is 401.
/// </summary>
public sealed class ProvisioningCredentialFilter(IOptions<EqProvisioningOptions> options) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var supplied = context.HttpContext.Request.Headers[EqProvisioningOptions.CredentialHeader];
        if (supplied.Count != 1 || !Matches(supplied[0], options.Value.Credential))
        {
            return new ProblemResult(StatusCodes.Status401Unauthorized, "unauthenticated", "A valid provisioning credential is required.");
        }
        return await next(context);
    }

    public static bool Matches(string? supplied, string? expected)
    {
        if (string.IsNullOrEmpty(supplied) || string.IsNullOrEmpty(expected)) return false;
        var a = SHA256.HashData(Encoding.UTF8.GetBytes(supplied));
        var b = SHA256.HashData(Encoding.UTF8.GetBytes(expected));
        try { return CryptographicOperations.FixedTimeEquals(a, b); }
        finally
        {
            CryptographicOperations.ZeroMemory(a);
            CryptographicOperations.ZeroMemory(b);
        }
    }
}
