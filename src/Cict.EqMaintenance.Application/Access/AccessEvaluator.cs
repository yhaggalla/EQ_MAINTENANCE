using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;

namespace Cict.EqMaintenance.Application.Access;

public enum FeatureDecision
{
    Allowed,
    /// <summary>No held role's ceiling allows the feature (403 forbidden_role).</summary>
    ForbiddenRole,
    /// <summary>The ceiling allows it but the matrix switched it off (403 feature_disabled).</summary>
    FeatureDisabled,
}

/// <summary>DATA_CONTRACT s14.3. Pure and side-effect free; roles must already be restricted to the four codes.</summary>
public static class AccessEvaluator
{
    public static bool IsOn(string role, string feature, AccessOverrides overrides)
    {
        var cell = AccessCeiling.Get(role, feature);
        return cell.State switch
        {
            CellState.Fixed => true,
            CellState.Toggle => overrides.Cells.TryGetValue((role, feature), out var on) ? on : cell.DefaultOn,
            _ => false, // NotAllowed always, whatever the database holds (R1)
        };
    }

    public static IReadOnlySet<string> Effective(IEnumerable<string> roles, AccessOverrides overrides)
    {
        var roleList = roles.Where(EqRoles.IsKnown).Distinct(StringComparer.Ordinal).ToList();
        return EqFeatures.All
            .Where(f => roleList.Any(r => IsOn(r, f, overrides)))
            .ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>Decision for a policy that needs every (or any) listed feature.</summary>
    public static FeatureDecision Decide(IEnumerable<string> roles, IReadOnlyCollection<string> features, bool any, AccessOverrides overrides)
    {
        var roleList = roles.Where(EqRoles.IsKnown).Distinct(StringComparer.Ordinal).ToList();
        var effective = Effective(roleList, overrides);
        var satisfied = any ? features.Any(effective.Contains) : features.All(effective.Contains);
        if (satisfied) return FeatureDecision.Allowed;
        // Distinguish "above every ceiling" from "switched off by the matrix".
        bool CeilingAllows(string f) => roleList.Any(r => AccessCeiling.Get(r, f).State != CellState.NotAllowed);
        var ceilingOk = any ? features.Any(CeilingAllows) : features.All(CeilingAllows);
        return ceilingOk ? FeatureDecision.FeatureDisabled : FeatureDecision.ForbiddenRole;
    }
}
