namespace Cict.EqMaintenance.Domain.Fac;

/// <summary>Due flags of a current cycle (DATA_CONTRACT s17.4).</summary>
public readonly record struct FacDue(bool Overdue, bool DueSoon, int? DaysOverdue, int? DueInDays);

/// <summary>
/// Pure FAC calendar and status rules (DATA_CONTRACT s1 "Calendar months", s17.3, s17.4, s17.11). Dates are Asia/Colombo business
/// dates; no I/O and no clock: callers pass "today".
/// </summary>
public static class FacRules
{
    public const int MaxQuantity = 1_000_000;
    public const int MaxNameLength = 200;
    public const int MaxNoteLength = 2000;
    public const int MaxRemarksLength = 4000;
    public const int MaxPhotosPerUpdate = 5;
    public const int PreviousCyclesShown = 14;

    /// <summary>
    /// Next due = date + interval: calendar months (same day number, clamped to the month end: 31 Jan + 1 month = 28/29 Feb) or days.
    /// </summary>
    public static DateOnly AddInterval(DateOnly date, int? months, int? days)
    {
        if (months is > 0) return date.AddMonths(months.Value);
        if (days is > 0) return date.AddDays(days.Value);
        throw new ArgumentException("An interval needs months or days.");
    }

    public static bool HasInterval(int? months, int? days) => months is > 0 || days is > 0;

    /// <summary>Start of the period containing <paramref name="date"/>: the day itself (Daily) or Monday of its ISO week (Weekly).</summary>
    public static DateOnly PeriodStart(DateOnly date, int intervalDays) => intervalDays switch
    {
        1 => date,
        7 => date.AddDays(-(((int)date.DayOfWeek + 6) % 7)),
        _ => throw new ArgumentException("Period cycles are Daily (1 day) or Weekly (7 days)."),
    };

    public static DateOnly PeriodEnd(DateOnly start, int intervalDays) => start.AddDays(intervalDays - 1);

    /// <summary>Overdue / due soon for an uncompleted current cycle (s17.4). A period cycle is never overdue (it becomes Missed).</summary>
    public static FacDue Due(DateOnly? dueOn, bool completed, bool period, DateOnly today, int dueSoonDays)
    {
        if (completed || dueOn is not { } due) return new FacDue(false, false, null, null);
        var diff = due.DayNumber - today.DayNumber;
        if (period) return new FacDue(false, diff >= 0, null, Math.Max(diff, 0));
        if (diff < 0) return new FacDue(true, false, -diff, null);
        return new FacDue(false, diff <= dueSoonDays, null, diff);
    }

    /// <summary>On time / late for a completed cycle (s17.4): no due date -> null days and "noDueDate".</summary>
    public static (string Result, int? LateDays) Timeliness(DateOnly? completedOn, DateOnly? dueOn, bool missed = false)
    {
        if (missed) return ("missed", null);
        if (completedOn is not { } c || dueOn is not { } d) return ("noDueDate", null);
        return c <= d ? ("onTime", null) : ("late", c.DayNumber - d.DayNumber);
    }

    /// <summary>
    /// Status shown for a job (s17.11). <paramref name="previousCompleted"/>: a completed cycle before the current one exists.
    /// </summary>
    public static string Status(string jobState, bool onHold, bool currentCompleted, int completedQuantity, bool period, bool previousCompleted, FacDue due)
    {
        if (jobState == FacJobStates.Closed) return "completed";
        if (onHold) return "onHold";
        if (currentCompleted) return "completed";
        if (completedQuantity > 0) return "inProgress";
        if (!period && previousCompleted && !due.Overdue && !due.DueSoon) return "completed";
        return "pending";
    }

    public static int Percent(int completed, int target) => target <= 0 ? 0 : (int)Math.Floor(100.0 * Math.Min(completed, target) / target);
}
