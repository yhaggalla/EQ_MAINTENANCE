using System.Security.Claims;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.Extensions.Options;

namespace Cict.EqMaintenance.Api.Security;

/// <summary>Policy names (API_CONTRACT s2). "F:a,b" needs every feature, "A:a,b" needs at least one.</summary>
public static class EqPolicies
{
    public const string Session = "EqSession";
    public const string FeaturePrefix = "F:";
    public const string AnyFeaturePrefix = "A:";

    public static string Feature(params string[] features) => FeaturePrefix + string.Join(',', features);
    public static string AnyFeature(params string[] features) => AnyFeaturePrefix + string.Join(',', features);

    public static TBuilder RequireFeature<TBuilder>(this TBuilder builder, params string[] features) where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(Feature(features));
}

public sealed class EqSessionRequirement : IAuthorizationRequirement;

public sealed class FeatureRequirement(IReadOnlyList<string> features, bool any) : IAuthorizationRequirement
{
    public IReadOnlyList<string> Features { get; } = features;
    public bool Any { get; } = any;
}

public sealed record EqResolution(bool Ready, UserProfile? Profile, IReadOnlyList<string> Roles, IReadOnlySet<string> Features, long PolicyVersion, AccessOverrides Overrides);

/// <summary>Resolves, once per request, the bound local profile and the effective Access-matrix features (DATA_CONTRACT s7, s14.3).</summary>
public sealed class EqRequestContext(ProfileAuthorizer profiles, IAccessOverrideProvider overrides)
{
    private Task<EqResolution>? _resolution;

    public Task<EqResolution> ResolveAsync(ClaimsPrincipal user, CancellationToken ct) => _resolution ??= ResolveCoreAsync(user, ct);

    private async Task<EqResolution> ResolveCoreAsync(ClaimsPrincipal user, CancellationToken ct)
    {
        var o = await overrides.GetAsync(ct);
        var roles = user.Claims
            .Where(c => c.Type is "role" or ClaimTypes.Role)
            .Select(c => c.Value);
        var check = await profiles.CheckAsync(
            user.FindFirst(EqAuthentication.SubjectClaim)?.Value ?? user.FindFirst(ClaimTypes.NameIdentifier)?.Value,
            user.FindFirst(EqAuthentication.BindingClaim)?.Value,
            roles, ct);
        if (check.Check != ProfileCheck.Ok) return new EqResolution(false, null, [], new HashSet<string>(), o.Version, o);
        return new EqResolution(true, check.Profile, check.Roles, AccessEvaluator.Effective(check.Roles, o), o.Version, o);
    }
}

public static class EqFailure
{
    public const string AccessNotReady = "access_not_ready";
}

public sealed class EqSessionHandler(EqRequestContext context, IHttpContextAccessor http) : AuthorizationHandler<EqSessionRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext ctx, EqSessionRequirement requirement)
    {
        var r = await context.ResolveAsync(ctx.User, http.HttpContext?.RequestAborted ?? default);
        if (r.Ready) ctx.Succeed(requirement);
        else ctx.Fail(new AuthorizationFailureReason(this, EqFailure.AccessNotReady));
    }
}

public sealed class FeatureHandler(EqRequestContext context, IHttpContextAccessor http) : AuthorizationHandler<FeatureRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext ctx, FeatureRequirement requirement)
    {
        var r = await context.ResolveAsync(ctx.User, http.HttpContext?.RequestAborted ?? default);
        if (!r.Ready)
        {
            ctx.Fail(new AuthorizationFailureReason(this, EqFailure.AccessNotReady));
            return;
        }
        var decision = AccessEvaluator.Decide(r.Roles, requirement.Features, requirement.Any, r.Overrides);
        switch (decision)
        {
            case FeatureDecision.Allowed: ctx.Succeed(requirement); break;
            case FeatureDecision.FeatureDisabled: ctx.Fail(new AuthorizationFailureReason(this, "feature_disabled")); break;
            default: ctx.Fail(new AuthorizationFailureReason(this, "forbidden_role")); break;
        }
    }
}

/// <summary>Builds "F:" / "A:" policies on demand; unknown feature keys yield a deny policy (fail closed).</summary>
public sealed class EqPolicyProvider(IOptions<AuthorizationOptions> options) : DefaultAuthorizationPolicyProvider(options)
{
    public override Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        bool any;
        if (policyName.StartsWith(EqPolicies.FeaturePrefix, StringComparison.Ordinal)) any = false;
        else if (policyName.StartsWith(EqPolicies.AnyFeaturePrefix, StringComparison.Ordinal)) any = true;
        else return base.GetPolicyAsync(policyName);

        var features = policyName[2..].Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (features.Length == 0 || !features.All(EqFeatures.IsKnown)) return Task.FromResult<AuthorizationPolicy?>(DenyPolicy());
        var policy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .AddRequirements(new EqSessionRequirement(), new FeatureRequirement(features, any))
            .Build();
        return Task.FromResult<AuthorizationPolicy?>(policy);
    }

    public static AuthorizationPolicy DenyPolicy() =>
        new AuthorizationPolicyBuilder().RequireAuthenticatedUser().RequireAssertion(_ => false).Build();
}

/// <summary>Maps authorization outcomes to the problem codes of API_CONTRACT s1.2 and s1.6.</summary>
public sealed class EqAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _default = new();

    public async Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult result)
    {
        if (result.Succeeded) { await next(context); return; }
        if (result.Challenged)
        {
            await ProblemWriter.WriteAsync(context, StatusCodes.Status401Unauthorized, "unauthenticated", "Sign in through the CICT Engineering Portal to use this application.");
            return;
        }
        if (result.Forbidden)
        {
            var code = result.AuthorizationFailure?.FailureReasons.FirstOrDefault()?.Message ?? "forbidden_role";
            var title = code switch
            {
                "access_not_ready" => "Your access to this application is not ready. Contact the EQ & FAC Asset Management Admin.",
                "feature_disabled" => "This feature is switched off for your role.",
                _ => "You do not have access to this resource.",
            };
            await ProblemWriter.WriteAsync(context, StatusCodes.Status403Forbidden, code, title);
            return;
        }
        await _default.HandleAsync(next, context, policy, result);
    }
}
