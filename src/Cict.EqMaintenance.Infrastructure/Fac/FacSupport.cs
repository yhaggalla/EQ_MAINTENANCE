using System.Text.Json;
using System.Text.Json.Serialization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Cict.EqMaintenance.Infrastructure.Fac;

// ---------------------------------------------------------------- request bodies (API_CONTRACT s4.23, s4.24, s4.26)
public sealed record CreateFacJob(string? DisciplineCode, string? TypeCode, string? Name, string? FrequencyCode, int? Quantity, string? Kind,
    Guid? PicProfileId, string? PicName, string? Mode, string? LastDoneOn, string? Remarks, Guid? JobPictureUploadId);

public sealed record EditFacJob(string? Version, string? DisciplineCode, string? TypeCode, string? Name, string? FrequencyCode, int? Quantity, string? Kind,
    Guid? PicProfileId, string? PicName, string? Mode, string? LastDoneOn, string? Remarks);

public sealed record FacVersionReason(string? Version, string? Reason);

public sealed record FacVersionOnly(string? Version);

public sealed record FacProgressBody(Guid? CycleId, string? CycleVersion, string? PeriodStart, int? Quantity, bool AllDone, string? WorkDate, string? Note,
    Guid[]? PhotoUploadIds, bool ConfirmCompletion, string? NextDueOn);

public sealed record FacDoneBody(string? PeriodStart, string? CycleVersion, string? Note, Guid[]? PhotoUploadIds);

public sealed record FacUndoBody(string? Reason);

public sealed record FacDisplayBody(string? Version, bool ShowOnDashboard, string? Reason);

public sealed record FacJobPictureBody(string? Version, Guid? PhotoUploadId);

public sealed record FacPhotoRemoveBody(string? Reason);

public sealed record FacCycleCorrection(string? CompletedOn, int? TargetQuantity, string? DueOn, bool? Reopen, bool? Complete,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? NextDueOn = null);

public sealed record FacUpdateCorrection(Guid UpdateId, int? Quantity, string? WorkDate, bool? Void);

public sealed record FacCorrectBody(string? Version, string? Reason, FacCycleCorrection? Cycle, FacUpdateCorrection[]? Updates);

public sealed record FacDueDateBody(string? Version, string? DueOn, string? Reason);

public sealed record FacListItemBody(string? Code, string? Name, int? SortOrder, string? Icon, string? Kind, int? IntervalMonths, int? IntervalDays, string? CycleBasis);

public sealed record FacListEditBody(string? Version, string? Name, int? SortOrder, string? Icon, int? IntervalMonths, int? IntervalDays);

public sealed record FacSettingsBody(string? Version, int? DueSoonDays, int? DashboardRefreshSeconds, int? DashboardScrollPixelsPerSecond);

public sealed record FacImportResolution(int SourceRow, int? SplitIndex, string? Resolution);

public sealed record FacImportPreviewBody(JsonElement Source);

public sealed record FacImportConfirmBody(JsonElement Source, string? PreviewHash, FacImportResolution[]? Resolutions);

/// <summary>Caller context for FAC reads and resource rules (the endpoint policy already enforced its own features).</summary>
public sealed record FacCaller(Guid ProfileId, IReadOnlySet<string> Features, IReadOnlyList<string> Roles, AccessOverrides Overrides)
{
    public bool Has(string feature) => Features.Contains(feature);

    /// <summary>Refuses unless at least one feature is held: 403 forbidden_role above every ceiling, feature_disabled when switched off.</summary>
    public void RequireAny(params string[] features)
    {
        var decision = AccessEvaluator.Decide(Roles, features, true, Overrides);
        if (decision == FeatureDecision.Allowed) return;
        throw decision == FeatureDecision.FeatureDisabled
            ? new EqProblemException(403, "feature_disabled", "This feature is switched off for your role.")
            : new EqProblemException(403, "forbidden_role", "You do not have access to this resource.");
    }
}

/// <summary>Locks, the data version, settings and small shared rules of the FAC section.</summary>
public static class FacData
{
    /// <summary>The FAC job aggregate lock (DATA_CONTRACT s17.5: lock the job, then its cycles), held until commit.</summary>
    public static async Task LockJobAsync(EqDbContext db, Guid jobId, CancellationToken ct)
    {
        // Imports take this lock exclusively before reading the import lock/progress state. Shared holders may still update
        // different jobs concurrently, but a confirm cannot race the first progress or an Admin master edit.
        await db.Database.ExecuteSqlRawAsync("DECLARE @r int; EXEC @r = sp_getapplock @Resource = 'fac-import', @LockMode = 'Shared', @LockOwner = 'Transaction', @LockTimeout = 30000; IF @r < 0 THROW 51000, 'Lock timeout.', 1;", ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT [Id] FROM [eq].[FacJob] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {jobId}", ct);
    }

    /// <summary>Serializes import confirms and FAC list/settings writes that are not tied to one job.</summary>
    public static Task AppLockAsync(EqDbContext db, string resource, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync("DECLARE @r int; EXEC @r = sp_getapplock @Resource = {0}, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 30000; IF @r < 0 THROW 51000, 'Lock timeout.', 1;", [resource], ct);

    /// <summary>FacDataVersion + 1 in the caller's transaction (s18.4 cheap revalidation).</summary>
    public static Task TouchAsync(EqDbContext db, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "MERGE [eq].[FacDataVersion] WITH (HOLDLOCK) AS t USING (SELECT 1 AS [Id]) AS s ON t.[Id] = s.[Id] " +
            "WHEN MATCHED THEN UPDATE SET [Version] = t.[Version] + 1 WHEN NOT MATCHED THEN INSERT ([Id], [Version]) VALUES (1, 1);", ct);

    public static async Task<long> VersionAsync(EqDbContext db, CancellationToken ct) =>
        await db.FacDataVersions.AsNoTracking().Where(v => v.Id == 1).Select(v => (long?)v.Version).SingleOrDefaultAsync(ct) ?? 0;

    public static async Task<FacSettings> SettingsAsync(EqDbContext db, CancellationToken ct) =>
        await db.FacSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Id == 1, ct) ?? new FacSettings();

    public static async Task<string> NextNumberAsync(EqDbContext db, CancellationToken ct)
    {
        var conn = db.Database.GetDbConnection();
        await using var cmd = conn.CreateCommand();
        cmd.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();
        cmd.CommandText = "SELECT NEXT VALUE FOR [eq].[FacJobNumber]";
        var n = Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), System.Globalization.CultureInfo.InvariantCulture);
        return "FAC-" + n.ToString("00000", System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>Compares a client's cycleVersion with the loaded cycle and makes EF use it as the original value (409 on a race).</summary>
    public static void CheckCycleVersion(EqDbContext db, FacCycle cycle, string? version, Func<object> current)
    {
        if (string.IsNullOrWhiteSpace(version)) throw EqProblemException.Conflict("version_conflict", "The cycle changed before your update was saved. Reload and review.", current());
        byte[] token;
        try { token = Convert.FromBase64String(version); }
        catch (FormatException) { throw new EqProblemException(400, "version_required", "The cycle version is not valid."); }
        if (!token.AsSpan().SequenceEqual(cycle.RowVersion))
            throw EqProblemException.Conflict("version_conflict", "The cycle changed before your update was saved. Reload and review.", current());
        db.Entry(cycle).Property(x => x.RowVersion).OriginalValue = token;
    }

    public static string? Clean(string? value, int max, string field)
    {
        var v = Domain.Common.Rules.CleanText(value, max, out var e);
        if (e is not null) throw EqProblemException.Validation(field, e);
        return v;
    }

    public static string Required(string? value, int max, string field, string message)
    {
        var v = Clean(value, max, field);
        return v ?? throw EqProblemException.Validation(field, message);
    }

    /// <summary>The URL-safe token of a typed PIC name used by the pic filter (`name-&lt;slug&gt;`).</summary>
    public static string NameSlug(string name)
    {
        var chars = name.Trim().ToLowerInvariant().Select(c => char.IsAsciiLetterOrDigit(c) ? c : '-').ToArray();
        var s = new string(chars);
        while (s.Contains("--", StringComparison.Ordinal)) s = s.Replace("--", "-", StringComparison.Ordinal);
        return s.Trim('-');
    }

    public static string? ModeFromText(string? text) => text?.Trim().ToLowerInvariant() switch
    {
        null or "" => null,
        "in-house" or "inhouse" or "in house" => FacModes.InHouse,
        "outsource" or "outsourced" => FacModes.Outsource,
        _ => throw new FormatException("Unknown mode."),
    };

    public static string ModeLabel(string? mode) => mode switch { FacModes.InHouse => "In-house", FacModes.Outsource => "Outsource", _ => "" };

    public static string KindLabel(string kind) => kind switch { FacKinds.OneTime => "One time", FacKinds.Continuous => "Continuous", _ => "Recurring" };

    public static string ThumbUrl(Guid photoId) => $"/eq-maintenance/api/v1/fac/photos/{photoId}/content?size=thumb";

    public static string FullUrl(Guid photoId) => $"/eq-maintenance/api/v1/fac/photos/{photoId}/content?size=full";

    public static DateOnly Today(IClock clock) => BusinessDate.Today(clock);

    public static void Audit(EqDbContext db, ActorContext? actor, DateTime now, string action, Guid jobId, string? reason = null, object? before = null, object? after = null) =>
        AuditLog.Add(db, actor, now, action, "FacJob", jobId.ToString(), null, reason, before, after);
}
