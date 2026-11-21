namespace Cict.EqMaintenance.Domain.Access;

/// <summary>Access-matrix feature keys (DATA_CONTRACT s6, s14).</summary>
public static class EqFeatures
{
    public const string EqFleetView = "eq.fleet.view";
    public const string EqJobsView = "eq.jobs.view";
    public const string EqWork = "eq.work";
    public const string EqWorkAdmin = "eq.work.admin";
    public const string FacDashboardView = "fac.dashboard.view";
    public const string FacJobsView = "fac.jobs.view";
    public const string FacWork = "fac.work";
    public const string FacOneTimeJobsAdd = "fac.oneTimeJobs.add";
    public const string FacMasterListManage = "fac.masterList.manage";
    public const string FacWorkAdmin = "fac.work.admin";
    public const string ExportExcel = "export.excel";
    public const string AdminAccess = "admin.access";

    public static readonly IReadOnlyList<string> All =
    [
        EqFleetView, EqJobsView, EqWork, EqWorkAdmin, FacDashboardView, FacJobsView,
        FacWork, FacOneTimeJobsAdd, FacMasterListManage, FacWorkAdmin, ExportExcel, AdminAccess,
    ];

    public static bool IsKnown(string? key) => key is not null && All.Contains(key, StringComparer.Ordinal);
}
