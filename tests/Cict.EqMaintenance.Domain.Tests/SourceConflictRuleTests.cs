using Cict.EqMaintenance.Domain.Parameters;
using Xunit;

namespace Cict.EqMaintenance.Domain.Tests;

/// <summary>D-369 (user decision U2 Q1, 24 November 2026): only differing values or units are a source conflict.</summary>
public class SourceConflictRuleTests
{
    private static ParameterObservation Obs(decimal? n, string? unit, string? condition, string? text = null) =>
        new() { Id = Guid.NewGuid(), ParameterCode = "p", NumericValue = n, TextValue = text, Unit = unit, Condition = condition };

    [Fact]
    public void Equal_value_and_unit_with_one_blank_condition_agree()
    {
        ParameterObservation[] obs = [Obs(75m, "m/min", "65 t under spreader"), Obs(75m, "m/min", null)];
        Assert.False(SourceConflictRule.IsConflict(obs));
        Assert.Equal(1, SourceConflictRule.DistinctValues(obs));
        Assert.Equal("65 t under spreader", SourceConflictRule.Representative(obs)!.Condition); // the stated condition is the one shown
    }

    [Fact]
    public void Equal_value_and_unit_with_different_condition_text_agree() =>
        Assert.False(SourceConflictRule.IsConflict([Obs(5m, "min", "0 to 80 degrees"), Obs(5m, "min", "single, <= 5 min")]));

    [Fact]
    public void Numbers_compare_by_value_not_by_scale() =>
        Assert.False(SourceConflictRule.IsConflict([Obs(75m, "m/min", null), Obs(75.0000m, "m/min", null)]));

    [Theory]
    [InlineData(46, "m/min", 45.5, "m/min")] // gantry speed: differing values
    [InlineData(275, "kW", 270, "kW")]       // trolley motor power
    [InlineData(75, "m/min", 75, "m/s")]     // differing units
    public void Differing_value_or_unit_is_a_conflict(double a, string ua, double b, string ub) =>
        Assert.True(SourceConflictRule.IsConflict([Obs((decimal)a, ua, null), Obs((decimal)b, ub, null)]));

    [Fact]
    public void Text_values_compare_as_recorded()
    {
        Assert.False(SourceConflictRule.IsConflict([Obs(null, null, "a", "IP55"), Obs(null, null, null, "IP55")]));
        Assert.True(SourceConflictRule.IsConflict([Obs(null, null, null, "IP55"), Obs(null, null, null, "IP54")]));
    }

    [Fact]
    public void No_or_one_observation_is_never_a_conflict()
    {
        Assert.Equal(0, SourceConflictRule.DistinctValues([]));
        Assert.Null(SourceConflictRule.Representative([]));
        Assert.False(SourceConflictRule.IsConflict([Obs(63m, "m", null)]));
    }
}
