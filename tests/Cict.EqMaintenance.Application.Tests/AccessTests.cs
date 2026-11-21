using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Xunit;

namespace Cict.EqMaintenance.Application.Tests;

public class AccessEvaluatorTests
{
    private static AccessOverrides Overrides(params ((string, string), bool)[] cells) =>
        new(2, cells.ToDictionary(c => c.Item1, c => c.Item2));

    [Fact]
    public void Management_defaults_see_both_sections_but_cannot_write()
    {
        var f = AccessEvaluator.Effective([EqRoles.Management], AccessOverrides.None);
        Assert.Contains(EqFeatures.EqFleetView, f);
        Assert.Contains(EqFeatures.FacDashboardView, f);
        Assert.Contains(EqFeatures.ExportExcel, f);
        Assert.DoesNotContain(EqFeatures.EqWork, f);
        Assert.DoesNotContain(EqFeatures.FacWork, f);
        Assert.DoesNotContain(EqFeatures.AdminAccess, f);
    }

    [Fact]
    public void A_stored_override_never_widens_a_role_ceiling()
    {
        var o = Overrides(((EqRoles.Management, EqFeatures.EqWork), true), ((EqRoles.Management, EqFeatures.AdminAccess), true), ((EqRoles.EqTeam, EqFeatures.FacWork), true));
        Assert.DoesNotContain(EqFeatures.EqWork, AccessEvaluator.Effective([EqRoles.Management], o));
        Assert.DoesNotContain(EqFeatures.AdminAccess, AccessEvaluator.Effective([EqRoles.Management], o));
        Assert.DoesNotContain(EqFeatures.FacWork, AccessEvaluator.Effective([EqRoles.EqTeam], o));
    }

    [Fact]
    public void A_stored_override_cannot_switch_off_a_fixed_cell_but_can_switch_off_a_toggle_cell()
    {
        var o = Overrides(((EqRoles.EqTeam, EqFeatures.EqFleetView), false), ((EqRoles.EqTeam, EqFeatures.ExportExcel), false));
        var f = AccessEvaluator.Effective([EqRoles.EqTeam], o);
        Assert.Contains(EqFeatures.EqFleetView, f);        // fixed for EQ Team
        Assert.DoesNotContain(EqFeatures.ExportExcel, f);  // toggle, switched off
    }

    [Fact]
    public void Several_roles_receive_the_union()
    {
        var f = AccessEvaluator.Effective([EqRoles.EqTeam, EqRoles.FacTeam], AccessOverrides.None);
        Assert.Contains(EqFeatures.EqWork, f);
        Assert.Contains(EqFeatures.FacWork, f);
        Assert.DoesNotContain(EqFeatures.AdminAccess, f);
    }

    [Fact]
    public void Unknown_role_codes_contribute_nothing()
    {
        Assert.Empty(AccessEvaluator.Effective(["eq-maintenance:root", "PortalAdmin"], AccessOverrides.None));
    }

    [Fact]
    public void Decide_separates_forbidden_role_from_feature_disabled()
    {
        var off = Overrides(((EqRoles.Management, EqFeatures.EqFleetView), false));
        Assert.Equal(FeatureDecision.FeatureDisabled, AccessEvaluator.Decide([EqRoles.Management], [EqFeatures.EqFleetView], false, off));
        Assert.Equal(FeatureDecision.ForbiddenRole, AccessEvaluator.Decide([EqRoles.Management], [EqFeatures.EqWork], false, off));
        Assert.Equal(FeatureDecision.Allowed, AccessEvaluator.Decide([EqRoles.Management], [EqFeatures.FacJobsView], false, off));
    }

    [Fact]
    public void Decide_all_versus_any()
    {
        Assert.Equal(FeatureDecision.ForbiddenRole, AccessEvaluator.Decide([EqRoles.Management], [EqFeatures.EqFleetView, EqFeatures.EqWork], false, AccessOverrides.None));
        Assert.Equal(FeatureDecision.Allowed, AccessEvaluator.Decide([EqRoles.Management], [EqFeatures.EqFleetView, EqFeatures.EqWork], true, AccessOverrides.None));
    }
}

public class SessionNavigationTests
{
    private static NavigationModel For(params string[] roles) =>
        SessionNavigation.Build(AccessEvaluator.Effective(roles, AccessOverrides.None), roles);

    [Fact]
    public void Default_landing_by_role()
    {
        // FAC Team holds the toggle-on EQ tabs but is FAC-only by role: FAC Dashboard.
        Assert.Equal("/fac/dashboard", For(EqRoles.FacTeam).DefaultLanding);
        Assert.Equal("/eq/fleet", For(EqRoles.Admin).DefaultLanding);
        Assert.Equal("/eq/fleet", For(EqRoles.Management).DefaultLanding);
        Assert.Equal("/eq/fleet", For(EqRoles.EqTeam, EqRoles.FacTeam).DefaultLanding);
    }

    [Fact]
    public void Admin_sees_both_sections_and_the_admin_entry()
    {
        var n = For(EqRoles.Admin);
        Assert.Equal(["eq", "fac"], n.Sections.Select(s => s.Code));
        Assert.True(n.Admin);
        Assert.False(n.NoAccess);
    }

    [Fact]
    public void Fleet_switched_off_falls_back_to_the_first_permitted_tab()
    {
        var o = new AccessOverrides(2, new Dictionary<(string, string), bool> { [(EqRoles.Management, EqFeatures.EqFleetView)] = false });
        var features = AccessEvaluator.Effective([EqRoles.Management], o);
        var n = SessionNavigation.Build(features, [EqRoles.Management]);
        Assert.Equal("/eq/jobs/special", n.DefaultLanding);
        Assert.Equal(["jobs"], n.Sections.First(s => s.Code == "eq").Tabs);
    }

    [Fact]
    public void Nothing_permitted_is_no_access_without_a_landing()
    {
        var n = SessionNavigation.Build(new HashSet<string>(), [EqRoles.Management]);
        Assert.True(n.NoAccess);
        Assert.Null(n.DefaultLanding);
        Assert.Empty(n.Sections);
    }

    [Theory]
    [InlineData("/eq/fleet", EqFeatures.EqFleetView)]
    [InlineData("/eq/equipment/0b8f-1?main=01", EqFeatures.EqFleetView)]
    [InlineData("/EQ/Jobs/special/abc", EqFeatures.EqJobsView)]
    [InlineData("/fac/dashboard/jobs/9", EqFeatures.FacDashboardView)]
    [InlineData("/fac/jobs", EqFeatures.FacJobsView)]
    [InlineData("/admin/fac/import", EqFeatures.AdminAccess)]
    public void Page_routes_map_to_their_view_feature(string path, string feature) =>
        Assert.Equal(feature, SessionNavigation.RequiredFeatureForPage(path));

    [Theory]
    [InlineData("/")]
    [InlineData("/eq/equipmentx")]
    [InlineData("/adminx")]
    [InlineData("/nothing")]
    public void Other_routes_are_not_feature_gated(string path) => Assert.Null(SessionNavigation.RequiredFeatureForPage(path));
}

public class ProfileAuthorizerTests
{
    private sealed class FakeReader(params UserProfile[] profiles) : IUserProfileReader
    {
        public Task<UserProfile?> FindBoundAsync(Guid profileId, Guid portalSubjectId, CancellationToken ct) =>
            Task.FromResult(profiles.FirstOrDefault(p => p.ProfileId == profileId && p.PortalSubjectId == portalSubjectId));
    }

    private static readonly Guid Sub = Guid.Parse("4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11");
    private static readonly Guid Binding = Guid.Parse("9f3a7c20-1e44-4b8e-8d52-7c1a0b6d2e33");

    private static UserProfile Profile(bool active = true, params string[] roles) => new()
    {
        ProfileId = Binding, PortalSubjectId = Sub, IsActive = active, UserName = "u", NormalizedUserName = "U", DisplayName = "U",
        Roles = roles.Select(r => new UserProfileRole { ProfileId = Binding, RoleCode = r }).ToList(),
    };

    private static Task<ProfileResult> Check(UserProfile? profile, string? sub, string? binding, params string[] roles) =>
        new ProfileAuthorizer(profile is null ? new FakeReader() : new FakeReader(profile)).CheckAsync(sub, binding, roles, default);

    [Fact]
    public async Task Matching_active_profile_with_equal_roles_is_ready()
    {
        var r = await Check(Profile(true, EqRoles.EqTeam, EqRoles.FacTeam), Sub.ToString(), Binding.ToString(), EqRoles.FacTeam, EqRoles.EqTeam);
        Assert.Equal(ProfileCheck.Ok, r.Check);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("4B1D3F10-5C33-4D6A-9D1C-0A2F6F3E9A11")]   // upper case is not canonical
    [InlineData("4b1d3f105c334d6a9d1c0a2f6f3e9a11")]       // no hyphens
    [InlineData("{4b1d3f10-5c33-4d6a-9d1c-0a2f6f3e9a11}")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task Non_canonical_subject_is_not_ready(string? sub) =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(true, EqRoles.EqTeam), sub, Binding.ToString(), EqRoles.EqTeam)).Check);

    [Fact]
    public async Task Missing_binding_claim_is_not_ready() =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(true, EqRoles.EqTeam), Sub.ToString(), null, EqRoles.EqTeam)).Check);

    [Fact]
    public async Task Binding_for_another_subject_is_not_ready() =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(true, EqRoles.EqTeam), Guid.NewGuid().ToString(), Binding.ToString(), EqRoles.EqTeam)).Check);

    [Fact]
    public async Task Inactive_profile_is_not_ready() =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(false, EqRoles.EqTeam), Sub.ToString(), Binding.ToString(), EqRoles.EqTeam)).Check);

    [Fact]
    public async Task Missing_profile_is_not_ready() =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(null, Sub.ToString(), Binding.ToString(), EqRoles.EqTeam)).Check);

    [Theory]
    [InlineData(EqRoles.Admin)]                                   // token has a role the profile does not hold
    [InlineData(EqRoles.EqTeam, EqRoles.FacTeam)]                 // profile lacks one of the token roles
    public async Task Role_sets_must_be_equal(params string[] tokenRoles) =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(true, EqRoles.EqTeam), Sub.ToString(), Binding.ToString(), tokenRoles)).Check);

    [Fact]
    public async Task Token_without_an_eq_role_is_not_ready() =>
        Assert.Equal(ProfileCheck.NotReady, (await Check(Profile(true, EqRoles.EqTeam), Sub.ToString(), Binding.ToString(), "PortalAdmin")).Check);
}
