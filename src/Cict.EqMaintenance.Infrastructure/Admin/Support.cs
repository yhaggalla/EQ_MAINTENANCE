using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

public static class Json
{
    public static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    public static string Serialize(object? value) => JsonSerializer.Serialize(value, Web);

    /// <summary>Bounded audit payload: never larger than the column (AuditEntry.MaxJsonLength).</summary>
    public static string? Bounded(object? value)
    {
        if (value is null) return null;
        var s = Serialize(value);
        return s.Length <= AuditEntry.MaxJsonLength ? s : Serialize(new { truncated = true, length = s.Length });
    }
}

public static class Hashing
{
    public static string Sha256Hex(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    public static string Sha256Hex(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));
}

/// <summary>rowversion tokens exposed as base64 <c>version</c> (API_CONTRACT s1.4).</summary>
public static class Versions
{
    public static string Token(byte[] rowVersion) => Convert.ToBase64String(rowVersion);

    /// <summary>
    /// Compares the client's version with the loaded row and makes EF use it as the original value, so a concurrent update that
    /// commits between this read and SaveChanges also fails (DbUpdateConcurrencyException -> 409).
    /// </summary>
    public static void Check<T>(EqDbContext db, T entity, string? version, Func<T, byte[]> rowVersion, Func<object> current) where T : class
    {
        if (string.IsNullOrWhiteSpace(version)) throw new EqProblemException(400, "version_required", "The record version is required.");
        byte[] token;
        try { token = Convert.FromBase64String(version); }
        catch (FormatException) { throw new EqProblemException(400, "version_required", "The record version is not valid."); }
        if (!token.AsSpan().SequenceEqual(rowVersion(entity)))
            throw EqProblemException.Conflict("version_conflict", "The record changed before your update was saved.", current());
        db.Entry(entity).Property("RowVersion").OriginalValue = token;
    }
}

public static class Actors
{
    /// <summary>The acting profile, or null for an explicit AdminCli run (import or disposable fixture seed) that has no profile.</summary>
    public static Guid? By(this ActorContext? actor) => actor is null || actor.ProfileId == Guid.Empty ? null : actor.ProfileId;

    public static ActorContext System(string correlation) => new(Guid.Empty, Guid.Empty, correlation);
}

public static class AuditLog
{
    public static void Add(EqDbContext db, ActorContext? actor, DateTime now, string action, string entityType, string entityId,
        Guid? equipmentId = null, string? reason = null, object? before = null, object? after = null)
    {
        db.AuditEntries.Add(new AuditEntry
        {
            OccurredUtc = now,
            ActorProfileId = actor.By(),
            ActorSubjectId = actor is null || actor.SubjectId == Guid.Empty ? null : actor.SubjectId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            EquipmentId = equipmentId,
            CorrelationId = actor?.CorrelationId ?? "import",
            IdempotencyKey = actor?.IdempotencyKey,
            Reason = reason is { Length: > 1000 } ? reason[..1000] : reason,
            BeforeJson = Json.Bounded(before),
            AfterJson = Json.Bounded(after),
        });
    }
}

/// <summary>Outcome of a command: HTTP status and JSON body (stored verbatim for an idempotent replay).</summary>
public sealed record CommandOutcome(int Status, object? Body);

public sealed record CommandReply(int Status, string BodyJson, bool Replayed);

/// <summary>
/// Runs a command in one transaction inside the EF execution strategy. POST commands also store an IdempotencyRecord in the same
/// transaction (DATA_CONTRACT s3.12, s8; API_CONTRACT s1.5): same key and request -> stored reply, different request -> 422.
/// A refusal (EqProblemException) rolls everything back and stores nothing.
/// </summary>
public sealed class CommandRunner(EqDbContext db, IClock clock)
{
    public static readonly TimeSpan Retention = TimeSpan.FromDays(30);

    /// <param name="lockAggregate">
    /// P07 (DATA_CONTRACT s5.1 steps 2-3): takes the aggregate lock (UPDLOCK, HOLDLOCK) inside the transaction BEFORE the
    /// idempotency re-check, so a same-key request that waited on the lock replays the winner's committed record instead of
    /// failing the version check (double-click, retry after a timeout while the first attempt still runs).
    /// </param>
    public async Task<CommandReply> RunAsync(ActorContext actor, string operation, string? targetId, string requestCanonical,
        Func<CancellationToken, Task<CommandOutcome>> command, CancellationToken ct, bool idempotent = true, Func<CancellationToken, Task>? lockAggregate = null,
        Func<CancellationToken, Task<object>>? currentOnConflict = null)
    {
        Guid key = Guid.Empty;
        if (idempotent && (actor.IdempotencyKey is null || !Guid.TryParse(actor.IdempotencyKey, out key)))
            throw new EqProblemException(400, "idempotency_key_required", "Header Idempotency-Key with a UUID is required.");
        var requestHash = Hashing.Sha256Hex(operation + "\n" + requestCanonical);

        if (idempotent)
        {
            var fast = await db.IdempotencyRecords.AsNoTracking().SingleOrDefaultAsync(r => r.ActorProfileId == actor.ProfileId && r.Key == key, ct);
            if (fast is not null) return Replay(fast, requestHash);
        }

        var strategy = db.Database.CreateExecutionStrategy();
        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                db.ChangeTracker.Clear();
                await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
                if (lockAggregate is not null) await lockAggregate(ct);
                if (idempotent)
                {
                    // Re-check inside the transaction (a same-key request that raced the first one replays it).
                    var again = await db.IdempotencyRecords.AsNoTracking().SingleOrDefaultAsync(r => r.ActorProfileId == actor.ProfileId && r.Key == key, ct);
                    if (again is not null) return Replay(again, requestHash);
                }
                var outcome = await command(ct);
                var body = Json.Serialize(outcome.Body);
                if (idempotent)
                {
                    var now = clock.UtcNow;
                    db.IdempotencyRecords.Add(new IdempotencyRecord
                    {
                        ActorProfileId = actor.ProfileId, Key = key, Operation = operation, TargetId = targetId, RequestHash = requestHash,
                        ResponseStatus = outcome.Status, ResponseBodyJson = body, CreatedUtc = now, ExpiresUtc = now + Retention,
                    });
                    await db.SaveChangesAsync(ct);
                }
                await tx.CommitAsync(ct);
                return new CommandReply(outcome.Status, body, false);
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            // A concurrent update committed between this request's version check and its save (JOB07): 409 with the current record.
            object? current = null;
            if (currentOnConflict is not null) { db.ChangeTracker.Clear(); current = await currentOnConflict(ct); }
            throw EqProblemException.Conflict("version_conflict", "The record changed before your update was saved. Reload and review.", current);
        }
        catch (DbUpdateException ex) when (idempotent && ex.InnerException is SqlException { Number: 2627 or 2601 } sql && sql.Message.Contains("IdempotencyRecord", StringComparison.Ordinal))
        {
            // s5.1 step 8: the same caller sent the same key concurrently for a different aggregate. Everything was rolled back;
            // replay the winner when it was the same request, else 422 idempotency_key_reused.
            db.ChangeTracker.Clear();
            var winner = await db.IdempotencyRecords.AsNoTracking().SingleOrDefaultAsync(r => r.ActorProfileId == actor.ProfileId && r.Key == key, ct);
            if (winner is null) throw EqProblemException.Conflict("version_conflict", "The record changed before your update was saved. Reload and review.");
            return Replay(winner, requestHash);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sql)
        {
            throw Translate(sql);
        }
    }

    private static CommandReply Replay(IdempotencyRecord record, string requestHash)
    {
        if (!string.Equals(record.RequestHash, requestHash, StringComparison.Ordinal))
            throw EqProblemException.Unprocessable("idempotency_key_reused", "This Idempotency-Key was already used for a different request.");
        return new CommandReply(record.ResponseStatus, record.ResponseBodyJson ?? "null", true);
    }

    /// <summary>Database-level refusals (the relational backstop of the application checks) as stable problem codes.</summary>
    public static EqProblemException Translate(SqlException sql)
    {
        var message = sql.Message;
        return sql.Number switch
        {
            2601 or 2627 when message.Contains("ActiveEngineering", StringComparison.Ordinal) =>
                EqProblemException.Conflict("hierarchy_slot_taken", "An active profile already holds this leadership assignment."),
            2601 or 2627 when message.Contains("SemanticKey", StringComparison.Ordinal) =>
                EqProblemException.Conflict("duplicate_semantic_key", "This semantic key already exists for this equipment or model."),
            2601 or 2627 when message.Contains("IX_PartPosition_EquipmentId_ComponentSubAssemblyId_ComponentIdentity", StringComparison.Ordinal) =>
                EqProblemException.Conflict("duplicate_major_component", "A major component with this name already exists in the selected sub assembly. Reload the register."),
            // P07 relational backstops of the position event order (s8): a parallel installation lost the race.
            2601 or 2627 when message.Contains("InstallationEvent", StringComparison.Ordinal) || message.Contains("UX_Installation_OneOpenSerialized", StringComparison.Ordinal) =>
                EqProblemException.Conflict("installation_changed", "The installed item at this position changed before your update was saved. Reload and review."),
            2601 or 2627 when message.Contains("ReplacementLine", StringComparison.Ordinal) =>
                EqProblemException.Unprocessable("duplicate_position", "This job already holds a committed line for this position."),
            2601 or 2627 when message.Contains("Code", StringComparison.Ordinal) =>
                EqProblemException.Conflict("duplicate_code", "This code is already in use."),
            2601 or 2627 => EqProblemException.Conflict("version_conflict", "The record changed before your update was saved."),
            547 when message.Contains("FOREIGN KEY", StringComparison.Ordinal) =>
                EqProblemException.Unprocessable("target_not_in_equipment", "A referenced record does not belong to this equipment or parent."),
            547 => EqProblemException.Unprocessable("validation_failed", "The change violates a data rule."),
            _ => throw new InvalidOperationException("Database command failed.", sql),
        };
    }
}
