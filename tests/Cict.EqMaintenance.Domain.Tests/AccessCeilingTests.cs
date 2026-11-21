using Cict.EqMaintenance.Domain.Access;
using Xunit;

namespace Cict.EqMaintenance.Domain.Tests;

public class AccessCeilingTests
{
    [Fact]
    public void There_are_four_roles_and_twelve_features()
    {
        Assert.Equal(4, EqRoles.All.Count);
        Assert.Equal(12, EqFeatures.All.Count);
        Assert.All(EqRoles.All, r => Assert.StartsWith("eq-maintenance:", r));
    }

    [Fact]
    public void Exactly_the_thirteen_documented_cells_are_toggleable()
    {
        var expected = new HashSet<(string, string)>
        {
            (EqRoles.FacTeam, EqFeatures.EqFleetView), (EqRoles.Management, EqFeatures.EqFleetView),
            (EqRoles.FacTeam, EqFeatures.EqJobsView), (EqRoles.Management, EqFeatures.EqJobsView),
            (EqRoles.EqTeam, EqFeatures.FacDashboardView), (EqRoles.Management, EqFeatures.FacDashboardView),
            (EqRoles.EqTeam, EqFeatures.FacJobsView), (EqRoles.Management, EqFeatures.FacJobsView),
            (EqRoles.FacTeam, EqFeatures.FacOneTimeJobsAdd), (EqRoles.FacTeam, EqFeatures.FacMasterListManage),
            (EqRoles.EqTeam, EqFeatures.ExportExcel), (EqRoles.FacTeam, EqFeatures.ExportExcel), (EqRoles.Management, EqFeatures.ExportExcel),
        };
        Assert.Equal(13, expected.Count);
        Assert.True(expected.SetEquals(AccessCeiling.ToggleableCells()));
    }

    [Fact]
    public void Admin_holds_every_feature_fixed_and_nothing_can_switch_it_off()
    {
        foreach (var f in EqFeatures.All)
            Assert.Equal(CellState.Fixed, AccessCeiling.Get(EqRoles.Admin, f).State);
    }

    [Theory]
    [InlineData(EqRoles.Management, EqFeatures.EqWork)]
    [InlineData(EqRoles.Management, EqFeatures.FacWork)]
    [InlineData(EqRoles.Management, EqFeatures.AdminAccess)]
    [InlineData(EqRoles.FacTeam, EqFeatures.EqWork)]
    [InlineData(EqRoles.FacTeam, EqFeatures.AdminAccess)]
    [InlineData(EqRoles.EqTeam, EqFeatures.FacWork)]
    [InlineData(EqRoles.EqTeam, EqFeatures.FacOneTimeJobsAdd)]
    [InlineData(EqRoles.EqTeam, EqFeatures.AdminAccess)]
    [InlineData(EqRoles.EqTeam, EqFeatures.EqWorkAdmin)]
    public void Cells_above_the_ceiling_are_not_allowed(string role, string feature) =>
        Assert.Equal(CellState.NotAllowed, AccessCeiling.Get(role, feature).State);

    [Fact]
    public void Management_has_no_write_feature_in_its_ceiling()
    {
        var writes = new[] { EqFeatures.EqWork, EqFeatures.EqWorkAdmin, EqFeatures.FacWork, EqFeatures.FacOneTimeJobsAdd, EqFeatures.FacMasterListManage, EqFeatures.FacWorkAdmin, EqFeatures.AdminAccess };
        Assert.All(writes, f => Assert.Equal(CellState.NotAllowed, AccessCeiling.Get(EqRoles.Management, f).State));
    }

    [Fact]
    public void Defaults_follow_the_contract()
    {
        Assert.True(AccessCeiling.Get(EqRoles.Management, EqFeatures.EqFleetView).DefaultOn);
        Assert.False(AccessCeiling.Get(EqRoles.FacTeam, EqFeatures.FacMasterListManage).DefaultOn);
        Assert.True(AccessCeiling.Get(EqRoles.FacTeam, EqFeatures.FacOneTimeJobsAdd).DefaultOn);
    }

    [Theory]
    [InlineData("eq-maintenance:root", EqFeatures.EqFleetView)]
    [InlineData(EqRoles.Admin, "eq.unknown")]
    [InlineData("", "")]
    public void Unknown_role_or_feature_fails_closed(string role, string feature) =>
        Assert.Equal(CellState.NotAllowed, AccessCeiling.Get(role, feature).State);
}
