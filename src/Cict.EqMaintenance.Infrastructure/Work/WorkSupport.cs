using System.Data.SqlTypes;
using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

public static class WorkStatuses
{
    public const string Pending = "pending";
    public const string Current = "current";
    public const string Completed = "completed";
    public static readonly IReadOnlyList<string> All = [Pending, Current, Completed];
}

public static class JobKinds
{
    public const string Repair = "repair";
    public const string Replacement = "replacement";
    public const string Project = "project";
    public static readonly IReadOnlyList<string> All = [Repair, Replacement, Project];
}

public static class TargetLevels
{
    public const string Equipment = "equipment";
    public const string Main = "main";
    public const string Sub = "sub";
    public const string Part = "part";
    public static readonly IReadOnlyList<string> All = [Equipment, Main, Sub, Part];
}

public static class LineStates
{
    public const string Committed = "committed";
    public const string Voided = "voided";
}

public static class InstallationStates
{
    public const string Open = "open";
    public const string Closed = "closed";
    public const string Voided = "voided";
}

public static class EventKinds
{
    public const string Replacement = "replacement";
    public const string Baseline = "baselineRecorded";
    public const string ConditionReplacement = "conditionReplacement";
}

/// <summary>
/// Business dates are Asia/Colombo calendar dates (UTC+05:30, no daylight saving; DATA_CONTRACT s1). Audit instants stay UTC and
/// never stand in for a physical work date.
/// </summary>
public static class BusinessDate
{
    public const int ColomboOffsetMinutes = 330;
    public static readonly DateOnly Earliest = new(2000, 1, 1);

    public static DateOnly Today(IClock clock) => Of(clock.UtcNow);

    public static DateOnly Of(DateTime utc) => DateOnly.FromDateTime(utc.AddMinutes(ColomboOffsetMinutes));

    public static string? Text(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>Optional date: null/empty -> null; anything else must be YYYY-MM-DD (422 validation_failed).</summary>
    public static DateOnly? Optional(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (!DateOnly.TryParseExact(value.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            throw EqProblemException.Validation(field, "Use YYYY-MM-DD.");
        return d;
    }

    /// <summary>A required physical work date: a real date, not in the future (Asia/Colombo) and not before 2000-01-01.</summary>
    public static DateOnly Work(string? value, string field, DateOnly today)
    {
        var d = Optional(value, field) ?? throw EqProblemException.Validation(field, "The date is required.");
        if (d > today) throw new EqProblemException(422, "date_in_future", "The work date cannot be in the future (Asia/Colombo).") { Errors = new Dictionary<string, string[]> { [field] = ["The date cannot be after today."] } };
        if (d < Earliest) throw EqProblemException.Validation(field, "The date cannot be before 2000-01-01.");
        return d;
    }
}

/// <summary>
/// Aggregate locks held until commit (DATA_CONTRACT s5.1 steps 2 and 5, s8). Positions are always locked in ascending SQL Server
/// uniqueidentifier order, so two transactions touching the same positions cannot deadlock on each other.
/// </summary>
public static class Locks
{
    public static Task JobAsync(EqDbContext db, Guid id, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[Job] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {id}", ct);

    public static Task EquipmentAsync(EqDbContext db, Guid id, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[Equipment] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {id}", ct);

    public static Task ComponentGroupAsync(EqDbContext db, Guid id, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[ComponentGroup] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {id}", ct);

    public static async Task PositionsAsync(EqDbContext db, IEnumerable<Guid> ids, CancellationToken ct)
    {
        foreach (var id in ids.Distinct().OrderBy(i => new SqlGuid(i)))
            await db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[PartPosition] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {id}", ct);
    }
}

public static class WorkText
{
    public static string? Clean(string? value, int max, string field, FieldErrors errors)
    {
        var v = Domain.Common.Rules.CleanText(value, max, out var e);
        if (e is not null) errors.Add(field, e);
        return v;
    }

    public static string Required(string? value, int max, string field, FieldErrors errors, string message)
    {
        var v = Domain.Common.Rules.CleanText(value, max, out var e);
        if (e is not null) errors.Add(field, e);
        else if (v is null) errors.Add(field, message);
        return v ?? "";
    }

    public static string Reason(string? value)
    {
        var r = Domain.Common.Rules.CleanText(value, Domain.Common.Rules.ReasonMax, out var error);
        if (error is not null) throw EqProblemException.Validation("reason", error);
        return r ?? throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
    }
}
