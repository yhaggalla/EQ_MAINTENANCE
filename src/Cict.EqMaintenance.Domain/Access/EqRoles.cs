namespace Cict.EqMaintenance.Domain.Access;

/// <summary>The four Portal role codes of EQ &amp; FAC Asset Management (DATA_CONTRACT s6). Technical identifiers are unchanged.</summary>
public static class EqRoles
{
    public const string Admin = "eq-maintenance:admin";
    public const string Management = "eq-maintenance:management";
    public const string EqTeam = "eq-maintenance:eq-team";
    public const string FacTeam = "eq-maintenance:fac-team";

    public static readonly IReadOnlyList<string> All = [Admin, Management, EqTeam, FacTeam];

    public static bool IsKnown(string? code) => code is not null && All.Contains(code, StringComparer.Ordinal);
}
