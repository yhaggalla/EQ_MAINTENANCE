using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Xunit;

namespace Cict.EqMaintenance.Domain.Tests;

public class RulesTests
{
    [Theory]
    [InlineData("hoist.drive.motor.a", true)]
    [InlineData("structure.portal.waterside.leg.a", true)]
    [InlineData("container.machinery-house", true)]
    [InlineData("hoist", false)]                 // one segment
    [InlineData("Hoist.drive", false)]           // upper case
    [InlineData("hoist..drive", false)]
    [InlineData("hoist.drive-", false)]
    [InlineData("hoist.drive motor", false)]
    [InlineData("a.b.c.d.e.f.g.h.i.j.k.l.m", false)] // 13 segments
    public void Semantic_key_grammar(string key, bool ok) => Assert.Equal(ok, Rules.IsSemanticKey(key));

    [Fact]
    public void Container_keys_are_recognised() => Assert.True(Rules.IsContainerKey("container.trolley"));

    [Theory]
    [InlineData("10", "code_unassigned_reserved")]
    [InlineData("00", "validation_failed")]
    [InlineData("1", "validation_failed")]
    [InlineData("181", "validation_failed")]
    [InlineData("18", null)]
    public void Admin_main_codes(string code, string? problem) => Assert.Equal(problem, CatalogueRules.MainCodeProblem(code));

    [Theory]
    [InlineData("181", "18", true)]
    [InlineData("180", "18", false)]
    [InlineData("191", "18", false)]
    [InlineData("18", "18", false)]
    public void Admin_sub_codes(string sub, string main, bool ok) => Assert.Equal(ok, CatalogueRules.IsSubCodeForMain(sub, main));

    [Fact]
    public void Only_two_operational_statuses_exist()
    {
        Assert.Equal(["readyForOps", "isolated"], OperationalStatuses.All);
        foreach (var legacy in new[] { "maintenance", "unreported", "breakdown", "", null }) Assert.False(OperationalStatuses.IsValid(legacy));
    }

    [Fact]
    public void Text_is_trimmed_bounded_and_control_characters_are_refused()
    {
        Assert.Equal("abc", Rules.CleanText("  abc ", 10, out var e1)); Assert.Null(e1);
        Assert.Null(Rules.CleanText("   ", 10, out _));
        Assert.Null(Rules.CleanText("abcdef", 3, out var e2)); Assert.NotNull(e2);
        Assert.Null(Rules.CleanText("a\u0001b", 10, out var e3)); Assert.NotNull(e3);
        Assert.Equal("QC01", Rules.NormalizeEquipmentCode(" qc01 "));
    }

    [Fact]
    public void Locked_names_are_the_user_confirmed_ones()
    {
        Assert.Equal("Spreader", CatalogueRules.LockedNames["061"]);
        Assert.Equal("Headblock", CatalogueRules.LockedNames["062"]);
        Assert.Equal(["048", "063"], CatalogueRules.ReservedSubCodes);
    }
}
