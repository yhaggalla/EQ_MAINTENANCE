namespace Cict.EqMaintenance.Domain.Access;

public enum CellState
{
    /// <summary>Above the role ceiling; can never be switched on.</summary>
    NotAllowed = 0,
    /// <summary>Always on for the role; cannot be switched off.</summary>
    Fixed = 1,
    /// <summary>Admin may switch it; the compiled default applies when no stored entry exists.</summary>
    Toggle = 2,
}

public readonly record struct AccessCell(CellState State, bool DefaultOn);

/// <summary>
/// Compiled role ceiling and default table (DATA_CONTRACT s6). Only the thirteen "Toggle" cells can ever be stored (R1).
/// This table is the only place where role ceilings are defined; the matrix never widens it.
/// </summary>
public static class AccessCeiling
{
    private static readonly AccessCell No = new(CellState.NotAllowed, false);
    private static readonly AccessCell Fix = new(CellState.Fixed, true);
    private static readonly AccessCell TogOn = new(CellState.Toggle, true);
    private static readonly AccessCell TogOff = new(CellState.Toggle, false);

    // Order inside each row: Admin, EqTeam, FacTeam, Management.
    private static readonly Dictionary<string, AccessCell[]> Rows = new(StringComparer.Ordinal)
    {
        [EqFeatures.EqFleetView] = [Fix, Fix, TogOn, TogOn],
        [EqFeatures.EqJobsView] = [Fix, Fix, TogOn, TogOn],
        [EqFeatures.EqWork] = [Fix, Fix, No, No],
        [EqFeatures.EqWorkAdmin] = [Fix, No, No, No],
        [EqFeatures.FacDashboardView] = [Fix, TogOn, Fix, TogOn],
        [EqFeatures.FacJobsView] = [Fix, TogOn, Fix, TogOn],
        [EqFeatures.FacWork] = [Fix, No, Fix, No],
        [EqFeatures.FacOneTimeJobsAdd] = [Fix, No, TogOn, No],
        [EqFeatures.FacMasterListManage] = [Fix, No, TogOff, No],
        [EqFeatures.FacWorkAdmin] = [Fix, No, No, No],
        [EqFeatures.ExportExcel] = [Fix, TogOn, TogOn, TogOn],
        [EqFeatures.AdminAccess] = [Fix, No, No, No],
    };

    private static int Column(string role) => role switch
    {
        EqRoles.Admin => 0,
        EqRoles.EqTeam => 1,
        EqRoles.FacTeam => 2,
        EqRoles.Management => 3,
        _ => -1,
    };

    /// <summary>Cell for a role and feature; unknown role or feature is NotAllowed (fail closed).</summary>
    public static AccessCell Get(string role, string feature)
    {
        var column = Column(role);
        return column >= 0 && Rows.TryGetValue(feature, out var row) ? row[column] : No;
    }

    public static bool IsToggleable(string role, string feature) => Get(role, feature).State == CellState.Toggle;

    public static IEnumerable<(string Role, string Feature)> ToggleableCells() =>
        from feature in EqFeatures.All
        from role in EqRoles.All
        where IsToggleable(role, feature)
        select (role, feature);
}
