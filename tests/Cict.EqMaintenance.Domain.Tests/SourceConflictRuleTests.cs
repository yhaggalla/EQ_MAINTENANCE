using Cict.EqMaintenance.Domain.Parameters;
using Xunit;

namespace Cict.EqMaintenance.Domain.Tests;

/// <summary>
/// D-380 (user decision of 24 November 2026, narrowing D-369): equal value and unit agree when the conditions are the same or one is
/// blank; two different non-blank conditions, or differing values or units, are a source conflict (Admin decision).
/// </summary>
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
    public void Equal_value_and_unit_with_both_conditions_blank_agree()
    {
        ParameterObservation[] obs = [Obs(45m, "m", null), Obs(45m, "m", "  ")];
        Assert.False(SourceConflictRule.IsConflict(obs));
        Assert.Equal(1, SourceConflictRule.DistinctValues(obs));
    }

    [Fact]
    public void Equal_value_and_unit_with_the_same_non_blank_condition_agree()
    {
        ParameterObservation[] obs = [Obs(180m, "m/min", "Empty spreader"), Obs(180m, "m/min", " Empty spreader ")];
        Assert.False(SourceConflictRule.IsConflict(obs));
        Assert.Equal(1, SourceConflictRule.DistinctValues(obs));
        Assert.False(SourceConflictRule.IsConflict([.. obs, Obs(180m, "m/min", null)])); // a blank third source joins the stated condition
    }

    [Fact]
    public void Equal_value_and_unit_with_two_different_non_blank_conditions_are_a_conflict()
    {
        ParameterObservation[] obs = [Obs(5m, "min", "0 to 80 degrees"), Obs(5m, "min", "single, <= 5 min")];
        Assert.True(SourceConflictRule.IsConflict(obs));
        Assert.Equal(2, SourceConflictRule.DistinctValues(obs));
        Assert.True(SourceConflictRule.IsConflict([.. obs, Obs(5m, "min", null)])); // a blank source does not reconcile them
        Assert.True(SourceConflictRule.IsConflict([Obs(5m, "min", "Empty spreader"), Obs(5m, "min", "empty spreader")])); // compared as recorded
    }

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
