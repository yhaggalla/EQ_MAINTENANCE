using System.Data;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Provisioning;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Provisioning;

/// <summary>
/// Idempotent, subject-keyed convergence of the local profile (DATA_CONTRACT s7; same rules as the Safety implementation so
/// Identity's echo checks pass). Runs in a SERIALIZABLE transaction inside the retrying execution strategy; a unique-key race
/// on first creation (subject or normalized user name) is re-read once, which turns a same-subject retry into an idempotent
/// result and another subject's user name into a stable conflict. Exactly one profile per subject persists.
/// </summary>
public sealed class UserProfileProvisioner(EqDbContext db, IClock clock) : IUserProvisioner
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<ProvisioningResult> ConvergeAsync(DesiredProfile desired, string correlationId, CancellationToken ct)
    {
        try
        {
            return await ExecuteAsync(desired, correlationId, ct);
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            db.ChangeTracker.Clear();
            return await ExecuteAsync(desired, correlationId, ct);
        }
    }

    private Task<ProvisioningResult> ExecuteAsync(DesiredProfile desired, string correlationId, CancellationToken ct)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        return strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var result = await ConvergeCoreAsync(desired, correlationId, ct);
            await tx.CommitAsync(ct);
            return result;
        });
    }

    // Also used by the guarded development seed, which owns the transaction for all replayed records.
    internal async Task<ProvisioningResult> ConvergeCoreAsync(DesiredProfile desired, string correlationId, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var profile = await db.UserProfiles.Include(p => p.Roles).SingleOrDefaultAsync(p => p.PortalSubjectId == desired.SubjectId, ct);

        if (profile is null)
        {
            if (desired.ExpectedLocalUserId is not null)
                throw ProvisioningRejectedException.Conflict("local_user_missing", "The expected local profile does not exist for this Portal subject.");
            await EnsureUserNameAvailableAsync(desired.NormalizedUserName, null, ct);
            profile = new UserProfile
            {
                ProfileId = Guid.NewGuid(),
                PortalSubjectId = desired.SubjectId,
                CreatedUtc = now,
            };
            Apply(profile, desired, now);
            db.UserProfiles.Add(profile);
            Append(profile, desired, ProvisioningEvent.Outcomes.Created, correlationId, now, audit: true);
            await db.SaveChangesAsync(ct);
            return ProvisioningRules.ToResult(profile, ProvisioningEvent.Outcomes.Created);
        }

        if (desired.ExpectedLocalUserId is Guid expected && expected != profile.ProfileId)
            throw ProvisioningRejectedException.Conflict("local_user_mismatch", "The expected local profile ID does not match the Portal subject binding.");

        if (desired.Revision < profile.PortalProjectionRevision)
            throw ProvisioningRejectedException.Conflict("stale_revision", "The desired revision is older than the revision already applied.");

        if (desired.Revision == profile.PortalProjectionRevision)
        {
            if (!string.Equals(desired.StateHash, profile.PortalStateHash, StringComparison.Ordinal))
                throw ProvisioningRejectedException.Conflict("revision_hash_conflict", "The same revision was applied with a different state hash.");
            if (!ProvisioningRules.StateMatches(profile, desired))
                throw ProvisioningRejectedException.Conflict("revision_state_conflict", "The same revision and state hash cannot describe a different profile state.");
            Append(profile, desired, ProvisioningEvent.Outcomes.Unchanged, correlationId, now, audit: false);
            await db.SaveChangesAsync(ct);
            return ProvisioningRules.ToResult(profile, ProvisioningEvent.Outcomes.Unchanged);
        }

        await EnsureUserNameAvailableAsync(desired.NormalizedUserName, profile.ProfileId, ct);
        var before = Snapshot(profile);
        Apply(profile, desired, now);
        if ((!profile.IsActive || ApprovalWork.ManagementOnly(desired.RoleCodes) || desired.RoleCodes.Count == 0) && profile.EngineeringLevel != EngineeringHierarchy.User)
        {
            profile.EngineeringLevel = EngineeringHierarchy.User;
            profile.HierarchyVersion++;
        }
        Append(profile, desired, ProvisioningEvent.Outcomes.Updated, correlationId, now, audit: true, beforeJson: before);
        await db.SaveChangesAsync(ct);
        return ProvisioningRules.ToResult(profile, ProvisioningEvent.Outcomes.Updated);
    }

    public async Task RecordRejectionAsync(ProvisioningRequest? request, Guid subjectId, string failureCode, string correlationId, CancellationToken ct)
    {
        if (subjectId == Guid.Empty) return;
        try
        {
            db.ChangeTracker.Clear();
            var profileId = await db.UserProfiles.AsNoTracking().Where(p => p.PortalSubjectId == subjectId).Select(p => (Guid?)p.ProfileId).SingleOrDefaultAsync(ct);
            var roles = request?.AppRoleCodes?.Where(r => r is not null && r.Length <= 64).Take(8).Order(StringComparer.Ordinal).ToList() ?? [];
            db.ProvisioningEvents.Add(new ProvisioningEvent
            {
                ProfileId = profileId,
                SubjectId = subjectId,
                Outcome = ProvisioningEvent.Outcomes.Rejected,
                Revision = Math.Max(0, request?.DesiredRevision ?? 0),
                StateHash = ProvisioningRules.IsStateHash(request?.DesiredStateHash) ? request!.DesiredStateHash! : "",
                RolesJson = Bound(JsonSerializer.Serialize(roles, Json), 400),
                Active = request?.Active ?? false,
                CorrelationId = Bound(correlationId, 128),
                OccurredUtc = clock.UtcNow,
                FailureCode = failureCode,
            });
            await db.SaveChangesAsync(ct);
        }
        catch (Exception ex) when (ex is DbUpdateException or SqlException or InvalidOperationException)
        {
            // The ledger row is evidence only; failing to write it must not change the answer Identity receives.
        }
        finally
        {
            db.ChangeTracker.Clear();
        }
    }

    private static void Apply(UserProfile profile, DesiredProfile desired, DateTime now)
    {
        profile.UserName = desired.UserName;
        profile.NormalizedUserName = desired.NormalizedUserName;
        profile.DisplayName = desired.DisplayName;
        profile.Email = desired.Email;
        profile.IsActive = desired.Active;
        profile.PortalProjectionRevision = desired.Revision;
        profile.PortalStateHash = desired.StateHash;
        profile.UpdatedUtc = now;

        var wanted = desired.RoleCodes.ToHashSet(StringComparer.Ordinal);
        profile.Roles.RemoveAll(r => !wanted.Contains(r.RoleCode));
        foreach (var code in wanted.Except(profile.Roles.Select(r => r.RoleCode), StringComparer.Ordinal).Order(StringComparer.Ordinal))
            profile.Roles.Add(new UserProfileRole { ProfileId = profile.ProfileId, RoleCode = code, GrantedUtc = now });
    }

    private void Append(UserProfile profile, DesiredProfile desired, string outcome, string correlationId, DateTime now, bool audit, string? beforeJson = null)
    {
        var rolesJson = JsonSerializer.Serialize(desired.RoleCodes, Json);
        db.ProvisioningEvents.Add(new ProvisioningEvent
        {
            ProfileId = profile.ProfileId,
            SubjectId = desired.SubjectId,
            Outcome = outcome,
            Revision = desired.Revision,
            StateHash = desired.StateHash,
            RolesJson = rolesJson,
            Active = desired.Active,
            CorrelationId = Bound(correlationId, 128),
            OccurredUtc = now,
        });
        if (!audit) return;
        // The caller is the Portal service, authenticated by the provisioning credential; the request names only the target
        // subject and carries no trusted initiator. The audit row therefore has no human actor (DATA_CONTRACT s3.12: actor null
        // for provisioning): the target stays in EntityId (the profile) and in the ledger row above (SubjectId), never in
        // ActorSubjectId, so a PortalAdmin's grant or deactivation is not attributed to the affected user (R03 F5).
        db.AuditEntries.Add(new AuditEntry
        {
            OccurredUtc = now,
            ActorProfileId = null,
            ActorSubjectId = null,
            Action = "provisioning.converge",
            EntityType = "UserProfile",
            EntityId = profile.ProfileId.ToString("D"),
            CorrelationId = Bound(correlationId, 128),
            BeforeJson = beforeJson,
            AfterJson = Snapshot(profile, outcome),
        });
    }

    /// <summary>Bounded audit payload: no names, e-mail addresses, credentials or tokens.</summary>
    private static string Snapshot(UserProfile profile, string? outcome = null) => JsonSerializer.Serialize(new
    {
        outcome,
        revision = profile.PortalProjectionRevision,
        stateHash = profile.PortalStateHash,
        roles = profile.Roles.Select(r => r.RoleCode).Order(StringComparer.Ordinal),
        active = profile.IsActive,
        engineeringSection = profile.EngineeringSection,
        engineeringLevel = profile.EngineeringLevel,
    }, Json);

    private async Task EnsureUserNameAvailableAsync(string normalizedUserName, Guid? ownProfileId, CancellationToken ct)
    {
        var taken = await db.UserProfiles.AsNoTracking().AnyAsync(
            p => p.NormalizedUserName == normalizedUserName && (ownProfileId == null || p.ProfileId != ownProfileId), ct);
        if (taken)
            throw ProvisioningRejectedException.Conflict("username_conflict", "The normalized user name is already owned by another Portal subject.");
    }

    private static string Bound(string value, int max) => value.Length <= max ? value : value[..max];

    private static bool IsUniqueViolation(DbUpdateException ex) =>
        ex.InnerException is SqlException sql && sql.Errors.Cast<SqlError>().Any(e => e.Number is 2601 or 2627);
}
