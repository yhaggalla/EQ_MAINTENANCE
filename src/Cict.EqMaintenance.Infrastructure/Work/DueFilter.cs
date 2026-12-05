using Cict.EqMaintenance.Application.Abstractions;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>
/// Repair-U2ag (D-572): the "Due" filter of FAC Jobs (current cycle due date) and EQ Jobs > Spare parts condition (next predicted
/// replacement). Query contract, the same on every list and export: <c>due=1m|3m|6m|12m|range</c>, <c>dueFrom</c> / <c>dueTo</c>
/// (yyyy-MM-dd, only with <c>range</c>, both inclusive) and <c>dueOverdue=1</c>. The window starts at the business date
/// (Asia/Colombo, from the server clock, never the browser) and ends at the same day N calendar months later (inclusive) or at To.
/// Items without a due date never match. <c>dueOverdue=1</c> adds the items that are already past due (the existing Overdue flag).
/// </summary>
public sealed record DueFilter(string Period, DateOnly? From, DateOnly? To, bool IncludeOverdue)
{
    public static readonly IReadOnlyList<string> Periods = ["1m", "3m", "6m", "12m", "range"];

    private static readonly Dictionary<string, int> Months = new() { ["1m"] = 1, ["3m"] = 3, ["6m"] = 6, ["12m"] = 12 };

    /// <summary>Parses the four query values; null when no Due period is chosen (then there is no Due filter). Invalid input is a validation problem.</summary>
    public static DueFilter? Parse(string? due, string? dueFrom, string? dueTo, string? dueOverdue)
    {
        if (dueOverdue is not (null or "" or "0" or "1")) throw EqProblemException.Validation("dueOverdue", "1 or leave it out.");
        if (string.IsNullOrEmpty(due))
        {
            if (!string.IsNullOrEmpty(dueFrom)) throw EqProblemException.Validation("dueFrom", "Only with due=range.");
            if (!string.IsNullOrEmpty(dueTo)) throw EqProblemException.Validation("dueTo", "Only with due=range.");
            return null;
        }
        if (!Periods.Contains(due, StringComparer.Ordinal)) throw EqProblemException.Validation("due", "1m, 3m, 6m, 12m or range.");
        var overdue = dueOverdue == "1";
        if (due != "range")
        {
            if (!string.IsNullOrEmpty(dueFrom)) throw EqProblemException.Validation("dueFrom", "Only with due=range.");
            if (!string.IsNullOrEmpty(dueTo)) throw EqProblemException.Validation("dueTo", "Only with due=range.");
            return new DueFilter(due, null, null, overdue);
        }
        var from = BusinessDate.Optional(dueFrom, "dueFrom");
        var to = BusinessDate.Optional(dueTo, "dueTo");
        if (from is null && to is null) throw EqProblemException.Validation("dueFrom", "Give a From date, a To date or both.");
        if (from > to) throw EqProblemException.Validation("dueTo", "The To date cannot be before the From date.");
        return new DueFilter(due, from, to, overdue);
    }

    /// <summary>The inclusive window of not-yet-overdue items: from the later of From and the business date, to the period end or To.</summary>
    public (DateOnly Lower, DateOnly Upper) Window(DateOnly today)
    {
        var lower = From is { } f && f > today ? f : today;
        var upper = Period == "range" ? To ?? DateOnly.MaxValue : today.AddMonths(Months[Period]);
        return (lower, upper);
    }

    /// <summary>Whether an item matches: due inside the window, or (with Include overdue) already overdue. No due date never matches.</summary>
    public bool Matches(DateOnly? dueOn, bool overdue, DateOnly today)
    {
        if (dueOn is not { } due) return false;
        var (lower, upper) = Window(today);
        return (due >= lower && due <= upper) || (IncludeOverdue && overdue);
    }
}
