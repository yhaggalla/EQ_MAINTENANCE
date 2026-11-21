using CictEng.Auth;
using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace Cict.EqMaintenance.Api.Security;

/// <summary>
/// Shared Portal authentication (P05). The only scheme in the runtime host is the CictEng.Auth cookie scheme for audience
/// <c>urn:cict-eng:eq-maintenance</c>: RS256 over the Portal's direct JWKS, one HttpOnly cookie (an Authorization header next to
/// it is rejected), strict claim profile, unknown audiences and roles rejected. There is no development bypass, header or query
/// override; automated tests register their own scheme in the test project only.
/// </summary>
public static class EqAuthentication
{
    public const string Audience = "urn:cict-eng:eq-maintenance";
    public const string Scheme = SharedAuthContract.AuthenticationScheme;
    public const string SubjectClaim = "sub";
    public const string BindingClaim = SharedAuthContract.EqMaintenanceLocalUserIdClaim;

    /// <summary>
    /// Registers CictEng.Auth validation from the <c>SharedAuth</c> configuration section. Startup fails when the section is
    /// missing or incoherent, when it names any audience other than EQ's, or when the referenced contract version does not
    /// know the EQ audience (RC-13: an older CictEng.Auth refuses the audience, so the host fails closed).
    /// </summary>
    public static IServiceCollection AddEqSharedAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        var audience = configuration[$"{SharedAuthOptions.SectionName}:Audience"];
        if (!string.Equals(audience, Audience, StringComparison.Ordinal))
            throw new InvalidOperationException($"{SharedAuthOptions.SectionName}:Audience must be {Audience}.");

        services.AddCictEngSharedJwtValidation(configuration);
        services.PostConfigure<JwtBearerOptions>(Scheme, options =>
        {
            var validated = options.Events.OnTokenValidated;
            options.Events.OnTokenValidated = async context =>
            {
                await validated(context);
                if (context.Result is not null) return; // the shared profile validator already failed the token
                // Defence in depth: Identity issues no application audience while a password change is pending, so an
                // EQ-audience token that still carries the flag is treated as no session.
                var pending = context.Principal?.FindFirst(SharedAuthContract.PasswordChangeRequiredClaim)?.Value;
                if (!string.Equals(pending, "false", StringComparison.OrdinalIgnoreCase))
                    context.Fail("A password change is pending or the flag is malformed.");
            };
        });
        return services;
    }
}
