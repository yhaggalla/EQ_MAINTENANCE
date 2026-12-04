using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Users;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

public sealed record ApprovalChange(string Section, string Operation, string TargetKey, Guid? TargetId, Guid? EquipmentId,
    string Version, string Label, object? OldValue);

public sealed record ApprovalDecision(string? Reason);

public sealed record AssignHierarchy(string? Section, string? Level, long Version, string? Reason);

public sealed class ApprovalWork(EqDbContext db, IClock clock)
{
    private const string PreviewSavepoint = "ApprovalPreview";

    public static bool ManagementOnly(IReadOnlyCollection<string> roles) => roles.Count == 1 && roles.Contains(EqRoles.Management);

    public async Task<CommandOutcome> GateAsync(ActorContext actor, ApprovalChange change, object requested, string? reason,
        Func<CancellationToken, Task<CommandOutcome>> apply, CancellationToken ct, Func<CancellationToken, Task>? validate = null)
    {
        var profile = await ProfileAsync(actor.ProfileId, ct);
        var roles = Roles(profile);
        if (!profile.IsActive || ManagementOnly(roles)) throw Forbidden();
        var direct = CanDecide(profile, roles, change.Section);
        if (!direct && change.Operation is "sparepart.changeNextReplacement" or "sparepart.amend" or "sparepart.recordReplacement" or "sparepart.add"
            && await db.ApprovalRequests.AnyAsync(item => item.TargetKey == change.TargetKey && item.Operation == change.Operation
                && item.State == ApprovalRequest.Pending, ct))
            throw EqProblemException.Conflict("approval_already_pending", "A request for this change is already awaiting approval for this part.");
        CommandOutcome? outcome = null;
        if (direct) outcome = await apply(ct);
        else if (validate is not null) await validate(ct);
        else
        {
            var transaction = db.Database.CurrentTransaction ?? throw new InvalidOperationException("Approval requires a command transaction.");
            await transaction.CreateSavepointAsync(PreviewSavepoint, ct);
            await apply(ct);
            await transaction.RollbackToSavepointAsync(PreviewSavepoint, ct);
            db.ChangeTracker.Clear();
        }

        if (string.IsNullOrWhiteSpace(reason))
            throw EqProblemException.Unprocessable("approval_reason_required", "Enter a reason for this change.");
        var request = new ApprovalRequest
        {
            Id = Guid.CreateVersion7(), Section = change.Section, Operation = change.Operation, TargetKey = change.TargetKey,
            TargetId = change.TargetId, EquipmentId = change.EquipmentId, TargetVersion = change.Version, Label = change.Label,
            OldJson = Json.Serialize(change.OldValue), RequestedJson = Json.Serialize(requested), Reason = WorkText.Reason(reason),
            RequestedById = actor.ProfileId, RequestedUtc = clock.UtcNow,
            State = direct ? ApprovalRequest.SelfAuthorised : ApprovalRequest.Pending,
        };
        if (direct)
        {
            request.DecidedById = actor.ProfileId;
            request.DecidedUtc = request.RequestedUtc;
            request.DecisionReason = request.Reason;
        }
        db.ApprovalRequests.Add(request);
        Audit(actor, request, null);
        await db.SaveChangesAsync(ct);
        return outcome ?? new CommandOutcome(202, new { approvalId = request.Id, request.State, request.TargetKey, request.Section });
    }

    public Task LockAsync(Guid id, CancellationToken ct) => db.Database.ExecuteSqlInterpolatedAsync(
        $"SELECT [Id] FROM [eq].[ApprovalRequest] WITH (UPDLOCK, HOLDLOCK) WHERE [Id] = {id}", ct);

    public async Task<CommandOutcome> DecideAsync(ActorContext actor, Guid id, string decision, string? reason,
        Func<ApprovalRequest, UserProfile, CancellationToken, Task> apply, CancellationToken ct)
    {
        var profile = await ProfileAsync(actor.ProfileId, ct);
        var roles = Roles(profile);
        if (!profile.IsActive || ManagementOnly(roles)) throw Forbidden();
        var request = await db.ApprovalRequests.SingleOrDefaultAsync(item => item.Id == id, ct) ?? throw EqProblemException.NotFound();
        var own = request.RequestedById == actor.ProfileId;
        if (decision == ApprovalRequest.Withdrawn)
        {
            if (!own) throw Forbidden();
        }
        else
        {
            if (own) throw new EqProblemException(403, "approval_own_request", "You cannot decide your own request. You can withdraw it.");
            if (!CanDecide(profile, roles, request.Section)) throw Forbidden();
        }
        if (request.State != ApprovalRequest.Pending)
            throw EqProblemException.Conflict("approval_already_decided", "This request is no longer awaiting approval.");
        var decisionReason = decision == ApprovalRequest.Rejected ? WorkText.Reason(reason) : null;
        if (decision == ApprovalRequest.Approved)
            await apply(request, await ProfileAsync(request.RequestedById, ct), ct);

        request.State = decision;
        request.DecidedById = actor.ProfileId;
        request.DecidedUtc = clock.UtcNow;
        request.DecisionReason = decisionReason;
        Audit(actor, request, ApprovalRequest.Pending);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, new { request.Id, request.State });
    }

    public async Task<object> InboxAsync(Guid profileId, CancellationToken ct)
    {
        var profile = await ProfileAsync(profileId, ct);
        var roles = Roles(profile);
        if (ManagementOnly(roles)) throw Forbidden();
        var eq = CanDecide(profile, roles, EngineeringHierarchy.Eq);
        var fac = CanDecide(profile, roles, EngineeringHierarchy.Fac);
        var rows = db.ApprovalRequests.AsNoTracking();
        var decide = rows.Where(item => item.State == ApprovalRequest.Pending && item.RequestedById != profileId &&
            ((eq && item.Section == EngineeringHierarchy.Eq) || (fac && item.Section == EngineeringHierarchy.Fac)));
        var own = rows.Where(item => item.RequestedById == profileId);
        var count = await decide.CountAsync(ct);
        var pending = await decide.OrderBy(item => item.RequestedUtc).ThenBy(item => item.Id).Take(100).ToListAsync(ct);
        var mine = await own.OrderByDescending(item => item.State == ApprovalRequest.Pending).ThenByDescending(item => item.RequestedUtc).Take(100).ToListAsync(ct);
        var ids = pending.Concat(mine).SelectMany(item => new[] { item.RequestedById, item.DecidedById ?? item.RequestedById }).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(item => ids.Contains(item.ProfileId)).ToDictionaryAsync(item => item.ProfileId, item => item.DisplayName, ct);
        object View(ApprovalRequest item) => new
        {
            item.Id, item.Section, item.Operation, item.TargetKey, item.Label, item.RequestedUtc, item.State, item.Reason,
            item.DecidedUtc, item.DecisionReason, requester = names.GetValueOrDefault(item.RequestedById),
            decidedBy = item.DecidedById is { } decider ? names.GetValueOrDefault(decider) : null,
            oldValue = JsonSerializer.Deserialize<JsonElement>(item.OldJson), requestedValue = RequestedView(item),
        };
        return new { count, pending = pending.Select(View), mine = mine.Select(View) };
    }

    public async Task<object> PendingAsync(bool eq, bool fac, CancellationToken ct) => new
    {
        items = await db.ApprovalRequests.AsNoTracking()
            .Where(item => item.State == ApprovalRequest.Pending && ((eq && item.Section == EngineeringHierarchy.Eq) || (fac && item.Section == EngineeringHierarchy.Fac)))
            .Select(item => new { item.TargetKey, item.TargetId, item.EquipmentId, item.Operation }).Distinct().ToListAsync(ct),
    };

    public async Task<object> HierarchyAsync(CancellationToken ct) => new
    {
        department = EngineeringHierarchy.Department,
        sections = new[] { EngineeringHierarchy.Eq, EngineeringHierarchy.Fac },
        items = await db.UserProfiles.AsNoTracking().OrderByDescending(profile => profile.IsActive).ThenBy(profile => profile.DisplayName)
            .Select(profile => new { profile.ProfileId, profile.DisplayName, profile.UserName, active = profile.IsActive,
                section = profile.EngineeringSection, level = profile.EngineeringLevel, version = profile.HierarchyVersion }).ToListAsync(ct),
    };

    public async Task<CommandOutcome> AssignAsync(ActorContext actor, Guid id, AssignHierarchy body, CancellationToken ct)
    {
        if (body.Section is not (EngineeringHierarchy.Eq or EngineeringHierarchy.Fac))
            throw EqProblemException.Validation("section", "Choose EQ or FAC.");
        if (body.Level is not (EngineeringHierarchy.Hod or EngineeringHierarchy.SectionHead or EngineeringHierarchy.User))
            throw EqProblemException.Validation("level", "Choose HOD, Section Head or User.");
        var profile = await db.UserProfiles.Include(item => item.Roles).SingleOrDefaultAsync(item => item.ProfileId == id, ct) ?? throw EqProblemException.NotFound();
        if (body.Version != profile.HierarchyVersion)
            throw EqProblemException.Conflict("version_conflict", "This assignment changed. Reload and review.");
        if (!profile.IsActive) throw EqProblemException.Conflict("profile_inactive", "Only active profiles can be assigned.");
        var roles = Roles(profile);
        if (ManagementOnly(roles) && body.Level != EngineeringHierarchy.User)
            throw EqProblemException.Validation("level", "Management is read-only and cannot hold approval authority.");
        if (body.Level != EngineeringHierarchy.User && !EligibleForLeadership(roles, body.Section, body.Level))
            throw EqProblemException.Validation("level", body.Level == EngineeringHierarchy.Hod
                ? "HOD requires the EQ Team, FAC Team or Admin Portal role."
                : $"{body.Section} Section Head requires the {body.Section} Team or Admin Portal role.");
        if (body.Level != EngineeringHierarchy.User && await db.UserProfiles.AnyAsync(item => item.ProfileId != id && item.IsActive &&
            item.EngineeringLevel == body.Level && (body.Level == EngineeringHierarchy.Hod || item.EngineeringSection == body.Section), ct))
            throw EqProblemException.Conflict("hierarchy_slot_taken", "An active profile already holds this leadership assignment.");
        var reason = WorkText.Reason(body.Reason);
        var before = new { section = profile.EngineeringSection, level = profile.EngineeringLevel, version = profile.HierarchyVersion };
        profile.EngineeringLevel = body.Level;
        profile.EngineeringSection = body.Section;
        profile.HierarchyVersion++;
        var after = new { section = profile.EngineeringSection, level = profile.EngineeringLevel, version = profile.HierarchyVersion };
        AuditLog.Add(db, actor, clock.UtcNow, "access.hierarchy.assign", "UserProfile", id.ToString(), reason: reason, before: before, after: after);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, after);
    }

    /// <summary>
    /// Repair-U2ac2 A4 (D-534): whether the profile records changes of the section directly (Admin, HOD, the section's Section Head),
    /// the same rule as <see cref="GateAsync"/>. Used where no approval request exists (a back-dated job completion line).
    /// </summary>
    public async Task<bool> CanDecideAsync(Guid profileId, string section, CancellationToken ct)
    {
        var profile = await db.UserProfiles.AsNoTracking().Include(item => item.Roles).SingleOrDefaultAsync(item => item.ProfileId == profileId, ct);
        if (profile is null || !profile.IsActive) return false;
        var roles = Roles(profile);
        return !ManagementOnly(roles) && CanDecide(profile, roles, section);
    }

    private async Task<UserProfile> ProfileAsync(Guid id, CancellationToken ct) =>
        await db.UserProfiles.AsNoTracking().Include(profile => profile.Roles).SingleOrDefaultAsync(profile => profile.ProfileId == id, ct) ?? throw Forbidden();

    private static string[] Roles(UserProfile profile) => profile.Roles.Select(role => role.RoleCode).ToArray();

    private static object RequestedView(ApprovalRequest request) => request.Operation switch
    {
        "job.cancel" => new { cancelled = true },
        "job.reopen" => new { workStatus = "current" },
        "fac.job.deactivate" => new { state = "deactivated" },
        "fac.undo" => new { state = "undone" },
        "fac.photo.remove" => new { state = "removed" },
        "equipment.retire" => new { lifecycle = "retired" },
        "sparepart.voidLatest" => new { latestRecord = "voided" },
        "sparepart.recordReplacement" or "sparepart.add" => BackdatedView(request.RequestedJson),
        _ => JsonSerializer.Deserialize<JsonElement>(request.RequestedJson),
    };

    /// <summary>Repair-U2ac (D-528): the requested replacement of a back-dated register request (date and item, not the full body).</summary>
    private static object BackdatedView(string json)
    {
        using var document = JsonDocument.Parse(json);
        var body = document.RootElement;
        string? Text(string name) => body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
        return new { replacedOn = Text("replacedOn"), itemDescription = Text("itemDescription"), brand = Text("brand"), modelOrPartNumber = Text("modelOrPartNumber"),
            serialNumber = Text("serialNumber"), remarks = Text("remarks") };
    }

    private static bool EligibleForLeadership(IReadOnlyCollection<string> roles, string? section, string level) => roles.Contains(EqRoles.Admin)
        || ((level == EngineeringHierarchy.Hod || section == EngineeringHierarchy.Eq) && roles.Contains(EqRoles.EqTeam))
        || ((level == EngineeringHierarchy.Hod || section == EngineeringHierarchy.Fac) && roles.Contains(EqRoles.FacTeam));

    private static bool CanDecide(UserProfile profile, IReadOnlyCollection<string> roles, string section) =>
        EligibleForLeadership(roles, profile.EngineeringSection, profile.EngineeringLevel)
        && EngineeringHierarchy.CanDecide(profile, roles.Contains(EqRoles.Admin), ManagementOnly(roles), section);

    private static EqProblemException Forbidden() => new(403, "approval_forbidden", "You do not have authority for this approval action.");

    private void Audit(ActorContext actor, ApprovalRequest request, string? before) =>
        AuditLog.Add(db, actor, clock.UtcNow, "approval." + request.State, "ApprovalRequest", request.Id.ToString(), request.EquipmentId,
            reason: request.DecisionReason ?? request.Reason, before: new { state = before },
            after: new { request.State, request.Section, request.Operation, request.TargetKey, request.TargetVersion, request.RequestedById, request.DecidedById });
}
