using Cict.EqMaintenance.Domain.Fac;
using Xunit;

namespace Cict.EqMaintenance.Domain.Tests;

/// <summary>P08B: FAC calendar and status rules (DATA_CONTRACT s1 calendar months, s17.3, s17.4, s17.11; FAC03, FAC04).</summary>
public class FacRulesTests
{
    private static DateOnly D(string s) => DateOnly.ParseExact(s, "yyyy-MM-dd");

    [Theory]
    [InlineData("2027-01-31", 1, 0, "2027-02-28")]   // 31 January + 1 month, common year
    [InlineData("2028-01-31", 1, 0, "2028-02-29")]   // leap year
    [InlineData("2028-02-29", 12, 0, "2029-02-28")]  // annually from 29 February
    [InlineData("2026-08-31", 3, 0, "2026-11-30")]   // quarterly clamps to the month end
    [InlineData("2026-10-31", 4, 0, "2027-02-28")]   // tri-annually
    [InlineData("2026-08-31", 6, 0, "2027-02-28")]   // bi-annually
    [InlineData("2026-11-22", 24, 0, "2028-11-22")]  // once in 2 years
    [InlineData("2028-02-29", 36, 0, "2031-02-28")]  // once in 3 years
    [InlineData("2026-11-22", 60, 0, "2031-11-22")]  // once in 5 years
    [InlineData("2026-12-31", 0, 1, "2027-01-01")]   // daily
    [InlineData("2026-12-28", 0, 7, "2027-01-04")]   // weekly
    public void Next_due_uses_calendar_months_or_days(string from, int months, int days, string expected) =>
        Assert.Equal(D(expected), FacRules.AddInterval(D(from), months, days));

    [Fact]
    public void An_interval_is_required() => Assert.Throws<ArgumentException>(() => FacRules.AddInterval(D("2026-01-01"), null, null));

    [Theory]
    [InlineData("2026-11-22", 7, "2026-11-16")] // Sunday -> Monday of the ISO week
    [InlineData("2026-11-16", 7, "2026-11-16")] // Monday
    [InlineData("2027-01-01", 7, "2026-12-28")] // across the year end
    [InlineData("2026-11-22", 1, "2026-11-22")] // daily period is the day
    public void Period_start(string date, int days, string expected) => Assert.Equal(D(expected), FacRules.PeriodStart(D(date), days));

    [Fact]
    public void Due_soon_overdue_and_no_due_date()
    {
        var today = D("2026-11-22");
        Assert.Equal(new FacDue(true, false, 12, null), FacRules.Due(D("2026-11-10"), false, false, today, 7));
        Assert.Equal(new FacDue(false, true, null, 7), FacRules.Due(D("2026-11-29"), false, false, today, 7));
        Assert.Equal(new FacDue(false, false, null, 8), FacRules.Due(D("2026-11-30"), false, false, today, 7));
        Assert.Equal(new FacDue(false, true, null, 0), FacRules.Due(today, false, false, today, 7));
        Assert.Equal(default, FacRules.Due(null, false, false, today, 7));
        Assert.Equal(default, FacRules.Due(D("2026-11-10"), true, false, today, 7));
        // A period cycle is due soon (today / this week) and never overdue.
        Assert.Equal(new FacDue(false, true, null, 0), FacRules.Due(today, false, true, today, 7));
    }

    [Fact]
    public void Timeliness_of_completed_cycles()
    {
        Assert.Equal(("onTime", (int?)null), FacRules.Timeliness(D("2026-11-10"), D("2026-11-10")));
        Assert.Equal(("late", (int?)3), FacRules.Timeliness(D("2026-11-13"), D("2026-11-10")));
        Assert.Equal(("noDueDate", (int?)null), FacRules.Timeliness(D("2026-11-13"), null));
        Assert.Equal(("missed", (int?)null), FacRules.Timeliness(null, D("2026-11-10"), true));
    }

    [Fact]
    public void Status_rules()
    {
        var none = default(FacDue);
        Assert.Equal("onHold", FacRules.Status(FacJobStates.Active, true, false, 3, false, false, none));
        Assert.Equal("inProgress", FacRules.Status(FacJobStates.Active, false, false, 3, false, false, none));
        Assert.Equal("completed", FacRules.Status(FacJobStates.Closed, false, false, 0, false, true, none));
        Assert.Equal("completed", FacRules.Status(FacJobStates.Active, false, false, 0, false, true, none));
        Assert.Equal("pending", FacRules.Status(FacJobStates.Active, false, false, 0, false, true, new FacDue(false, true, null, 2)));
        Assert.Equal("pending", FacRules.Status(FacJobStates.Active, false, false, 0, false, false, none));
        Assert.Equal("completed", FacRules.Status(FacJobStates.Active, false, true, 1, true, false, none));
        Assert.Equal(83, FacRules.Percent(345, 414));
        Assert.Equal(100, FacRules.Percent(4, 4));
    }
}
