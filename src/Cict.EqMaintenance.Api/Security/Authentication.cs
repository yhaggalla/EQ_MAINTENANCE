using System.Text.Encodings.Web;
using Cict.EqMaintenance.Api.Http;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.Security;

public static class EqAuthentication
{
    /// <summary>
    /// Placeholder scheme until P05 registers the shared Portal JWT validation (cookie-only, audience urn:cict-eng:eq-maintenance).
    /// It never produces an identity, so every protected endpoint fails closed with 401. There is deliberately no developer
    /// bypass, header or query override in the runtime host; automated tests register their own scheme in the test project only.
    /// </summary>
    public const string UnconfiguredScheme = "EqSharedAuthNotConfigured";

    public const string SubjectClaim = "sub";
    public const string BindingClaim = "cict:binding:eq-maintenance:local_user_id";
}

public sealed class UnconfiguredAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Task.FromResult(AuthenticateResult.NoResult());

    protected override Task HandleChallengeAsync(AuthenticationProperties properties) =>
        ProblemWriter.WriteAsync(Context, StatusCodes.Status401Unauthorized, "unauthenticated", "Sign in through the CICT Engineering Portal to use this application.");

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) =>
        ProblemWriter.WriteAsync(Context, StatusCodes.Status403Forbidden, "forbidden_role", "You do not have access to this resource.");
}
