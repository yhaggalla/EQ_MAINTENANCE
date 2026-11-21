using Cict.EqMaintenance.Domain.Access;

namespace Cict.EqMaintenance.Application.Access;

public sealed record SectionTabs(string Code, IReadOnlyList<string> Tabs);

public sealed record NavigationModel(IReadOnlyList<SectionTabs> Sections, bool Admin, bool NoAccess, string? DefaultLanding);

/// <summary>Sections, tabs, role default landing and the page-route to feature map (DATA_CONTRACT s14.1, s14.4).</summary>
public static class SessionNavigation
{
    public static NavigationModel Build(IReadOnlySet<string> features, IReadOnlyCollection<string> roles)
    {
        var eqTabs = new List<string>();
        if (features.Contains(EqFeatures.EqFleetView)) eqTabs.Add("fleet");
        if (features.Contains(EqFeatures.EqJobsView)) eqTabs.Add("jobs");
        var facTabs = new List<string>();
        if (features.Contains(EqFeatures.FacDashboardView)) facTabs.Add("dashboard");
        if (features.Contains(EqFeatures.FacJobsView)) facTabs.Add("jobs");

        var sections = new List<SectionTabs>();
        if (eqTabs.Count > 0) sections.Add(new("eq", eqTabs));
        if (facTabs.Count > 0) sections.Add(new("fac", facTabs));
        var admin = features.Contains(EqFeatures.AdminAccess);
        var noAccess = sections.Count == 0 && !admin;

        string? landing = null;
        if (!noAccess)
        {
            var onlyFac = roles.Count > 0 && roles.All(r => r == EqRoles.FacTeam);
            var preferred = onlyFac ? "/fac/dashboard" : "/eq/fleet";
            landing = IsPermitted(preferred, features)
                ? preferred
                : new[] { "/eq/fleet", "/eq/jobs/special", "/fac/dashboard", "/fac/jobs" }.FirstOrDefault(p => IsPermitted(p, features));
        }
        return new NavigationModel(sections, admin, noAccess, landing);
    }

    private static bool IsPermitted(string route, IReadOnlySet<string> features) =>
        RequiredFeatureForPage(route) is { } f && features.Contains(f);

    /// <summary>
    /// Feature needed to view a SPA route (path below the base path). Null means the route is not feature-gated
    /// (landing, unknown route shell); the shell never contains record data.
    /// </summary>
    public static string? RequiredFeatureForPage(string path)
    {
        var p = "/" + path.Trim('/').ToLowerInvariant();
        if (Under(p, "/eq/fleet") || Under(p, "/eq/equipment")) return EqFeatures.EqFleetView;
        if (Under(p, "/eq/jobs")) return EqFeatures.EqJobsView;
        if (Under(p, "/fac/dashboard")) return EqFeatures.FacDashboardView;
        if (Under(p, "/fac/jobs")) return EqFeatures.FacJobsView;
        if (Under(p, "/admin")) return EqFeatures.AdminAccess;
        return null;
    }

    private static bool Under(string p, string prefix) => p == prefix || p.StartsWith(prefix + "/", StringComparison.Ordinal);
}
