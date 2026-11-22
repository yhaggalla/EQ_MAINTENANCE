using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Access;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Cict.EqMaintenance.Infrastructure.Admin;

/// <summary>
/// Stored Access-matrix overrides with the in-process cache of DATA_CONTRACT s14.3: the version row is re-read at most every
/// 15 seconds; a change saved in this process replaces the cache at once. Only toggleable cells are ever returned, and the
/// evaluator ignores anything else, so the matrix can never widen a role ceiling (R1).
/// </summary>
public sealed class SqlAccessOverrideProvider(IServiceScopeFactory scopes, IClock clock) : IAccessOverrideProvider
{
    public static readonly TimeSpan RecheckInterval = TimeSpan.FromSeconds(15);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private AccessOverrides? _cached;
    private DateTime _checkedUtc = DateTime.MinValue;

    public async Task<AccessOverrides> GetAsync(CancellationToken ct)
    {
        var cached = _cached;
        if (cached is not null && clock.UtcNow - _checkedUtc < RecheckInterval) return cached;
        await _gate.WaitAsync(ct);
        try
        {
            if (_cached is not null && clock.UtcNow - _checkedUtc < RecheckInterval) return _cached;
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<EqDbContext>();
            var version = await db.AccessPolicyVersions.AsNoTracking().Select(v => (long?)v.Version).SingleOrDefaultAsync(ct) ?? 1;
            if (_cached is null || _cached.Version != version) _cached = await LoadAsync(db, version, ct);
            _checkedUtc = clock.UtcNow;
            return _cached;
        }
        finally { _gate.Release(); }
    }

    /// <summary>Called by the saving request after commit, so this process applies the change immediately.</summary>
    public void Invalidate() { _cached = null; _checkedUtc = DateTime.MinValue; }

    public static async Task<AccessOverrides> LoadAsync(EqDbContext db, long version, CancellationToken ct)
    {
        var rows = await db.AccessPolicyEntries.AsNoTracking().ToListAsync(ct);
        var cells = rows.Where(r => AccessCeiling.IsToggleable(r.RoleCode, r.FeatureKey)).ToDictionary(r => (r.RoleCode, r.FeatureKey), r => r.IsOn);
        return new AccessOverrides(version, cells);
    }
}

/// <summary>Admin &gt; Access (DATA_CONTRACT s14.2, s14.5; API_CONTRACT s4.21; ACC02-ACC04).</summary>
public sealed class AccessMatrixAdmin(EqDbContext db, IClock clock)
{
    public static readonly IReadOnlyDictionary<string, string> RoleLabels = new Dictionary<string, string>
    {
        [EqRoles.Admin] = "Admin", [EqRoles.EqTeam] = "EQ Team", [EqRoles.FacTeam] = "FAC Team", [EqRoles.Management] = "Management",
    };

    public static readonly IReadOnlyDictionary<string, string> FeatureLabels = new Dictionary<string, string>
    {
        [EqFeatures.EqFleetView] = "EQ Fleet tab and equipment detail",
        [EqFeatures.EqJobsView] = "EQ Jobs tab",
        [EqFeatures.EqWork] = "EQ work and manual status",
        [EqFeatures.EqWorkAdmin] = "EQ corrections and reopen",
        [EqFeatures.FacDashboardView] = "FAC Dashboard tab",
        [EqFeatures.FacJobsView] = "FAC Jobs tab",
        [EqFeatures.FacWork] = "FAC work",
        [EqFeatures.FacOneTimeJobsAdd] = "Add FAC one-time jobs",
        [EqFeatures.FacMasterListManage] = "Manage FAC master job list",
        [EqFeatures.FacWorkAdmin] = "FAC corrections",
        [EqFeatures.ExportExcel] = "Excel export",
        [EqFeatures.AdminAccess] = "Admin pages",
    };

    private static readonly string[] RoleOrder = [EqRoles.Admin, EqRoles.EqTeam, EqRoles.FacTeam, EqRoles.Management];

    public async Task<object> GetAsync(CancellationToken ct)
    {
        var version = await db.AccessPolicyVersions.AsNoTracking().SingleOrDefaultAsync(ct);
        var policyVersion = version?.Version ?? 1;
        var overrides = await SqlAccessOverrideProvider.LoadAsync(db, policyVersion, ct);
        var entries = await db.AccessPolicyEntries.AsNoTracking().ToDictionaryAsync(e => (e.RoleCode, e.FeatureKey), ct);
        var names = await db.UserProfiles.AsNoTracking().ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        return new
        {
            version = policyVersion, policyVersion,
            roles = RoleOrder.Select(r => new { code = r, label = RoleLabels[r] }),
            features = EqFeatures.All.Select(f => new { key = f, label = FeatureLabels[f] }),
            cells = from f in EqFeatures.All
                    from r in RoleOrder
                    let cell = AccessCeiling.Get(r, f)
                    let entry = entries.GetValueOrDefault((r, f))
                    select new
                    {
                        roleCode = r, featureKey = f,
                        state = cell.State switch { CellState.Fixed => "fixedOn", CellState.Toggle => "toggle", _ => "notAllowed" },
                        isOn = AccessEvaluator.IsOn(r, f, overrides), isDefault = cell.State != CellState.Toggle || entry is null || entry.IsOn == cell.DefaultOn,
                        defaultOn = cell.DefaultOn,
                        updatedBy = entry?.UpdatedByProfileId is { } who ? new { profileId = who, displayName = names.GetValueOrDefault(who, "Unknown profile") } : null,
                        updatedUtc = entry?.UpdatedUtc,
                    },
        };
    }

    /// <summary>
    /// Applies a change set atomically under the matrix version (409 on a stale version). Any fixed or not-allowed cell refuses the
    /// whole request (422 access_cell_not_toggleable); unchanged cells write nothing; each changed cell writes an entry, an
    /// AccessPolicyChange and an AuditEntry in the same transaction (ACC02, ACC03).
    /// </summary>
    public async Task<CommandOutcome> ChangeAsync(ActorContext actor, ChangeAccess body, CancellationToken ct)
    {
        var changes = body.Changes ?? throw EqProblemException.Validation("changes", "Required.");
        if (body.Version is null) throw new EqProblemException(400, "version_required", "The matrix version is required.");
        var refused = changes.Where(c => c.RoleCode is null || c.FeatureKey is null || !AccessCeiling.IsToggleable(c.RoleCode, c.FeatureKey))
            .Select(c => new { roleCode = c.RoleCode, featureKey = c.FeatureKey }).ToList();
        if (refused.Count > 0)
            throw new EqProblemException(422, "access_cell_not_toggleable", "Only the toggleable cells can change; Admin rights and role ceilings are fixed. Nothing was applied.")
            { Extensions = new Dictionary<string, object?> { ["cells"] = refused } };
        if (changes.Any(c => c.IsOn is null)) throw EqProblemException.Validation("changes", "Each change needs isOn.");
        if (changes.GroupBy(c => (c.RoleCode, c.FeatureKey)).Any(g => g.Count() > 1)) throw EqProblemException.Validation("changes", "A cell is listed twice.");
        var reason = Domain.Common.Rules.CleanText(body.Reason, Domain.Common.Rules.ReasonMax, out var re);
        if (re is not null) throw EqProblemException.Validation("reason", re);

        var versionRow = await db.AccessPolicyVersions.SingleOrDefaultAsync(ct);
        var current = versionRow?.Version ?? 1;
        if (body.Version != current) throw EqProblemException.Conflict("version_conflict", "The Access matrix changed before your update was saved.", await GetAsync(ct));
        var overrides = await SqlAccessOverrideProvider.LoadAsync(db, current, ct);
        var entries = await db.AccessPolicyEntries.ToDictionaryAsync(e => (e.RoleCode, e.FeatureKey), ct);
        var now = clock.UtcNow;
        var effective = changes.Where(c => AccessEvaluator.IsOn(c.RoleCode!, c.FeatureKey!, overrides) != c.IsOn).ToList();
        if (effective.Count == 0) return new CommandOutcome(200, await GetAsync(ct));

        var next = current + 1;
        if (versionRow is null)
        {
            versionRow = new AccessPolicyVersion { Id = 1, Version = next, UpdatedUtc = now, UpdatedByProfileId = actor.By() };
            db.AccessPolicyVersions.Add(versionRow);
        }
        else
        {
            versionRow.Version = next; versionRow.UpdatedUtc = now; versionRow.UpdatedByProfileId = actor.By();
        }
        foreach (var c in effective)
        {
            var key = (c.RoleCode!, c.FeatureKey!);
            var old = AccessEvaluator.IsOn(c.RoleCode!, c.FeatureKey!, overrides);
            if (entries.TryGetValue(key, out var entry)) { entry.IsOn = c.IsOn!.Value; entry.UpdatedUtc = now; entry.UpdatedByProfileId = actor.By(); }
            else db.AccessPolicyEntries.Add(new AccessPolicyEntry { RoleCode = c.RoleCode!, FeatureKey = c.FeatureKey!, IsOn = c.IsOn!.Value, UpdatedUtc = now, UpdatedByProfileId = actor.By() });
            db.AccessPolicyChanges.Add(new AccessPolicyChange { PolicyVersion = next, RoleCode = c.RoleCode!, FeatureKey = c.FeatureKey!, OldIsOn = old, NewIsOn = c.IsOn!.Value, Reason = reason, ActorProfileId = actor.ProfileId, OccurredUtc = now });
            AuditLog.Add(db, actor, now, "access.change", "AccessPolicyEntry", $"{c.RoleCode}|{c.FeatureKey}", reason: reason, before: new { isOn = old }, after: new { isOn = c.IsOn, policyVersion = next });
        }
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await GetAsync(ct));
    }

    public async Task<object> ChangesAsync(string? roleCode, string? featureKey, long? before, int limit, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var q = db.AccessPolicyChanges.AsNoTracking().AsQueryable();
        if (!string.IsNullOrEmpty(roleCode)) q = q.Where(c => c.RoleCode == roleCode);
        if (!string.IsNullOrEmpty(featureKey)) q = q.Where(c => c.FeatureKey == featureKey);
        if (before is { } b) q = q.Where(c => c.Id < b);
        var rows = await q.OrderByDescending(c => c.Id).Take(limit + 1).ToListAsync(ct);
        var names = await db.UserProfiles.AsNoTracking().ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        return new
        {
            items = rows.Take(limit).Select(c => new
            {
                id = c.Id, policyVersion = c.PolicyVersion, roleCode = c.RoleCode, featureKey = c.FeatureKey, oldIsOn = c.OldIsOn, newIsOn = c.NewIsOn, reason = c.Reason,
                actor = new { profileId = c.ActorProfileId, displayName = names.GetValueOrDefault(c.ActorProfileId, "Unknown profile") }, occurredUtc = c.OccurredUtc,
            }),
            nextCursor = rows.Count > limit ? rows[limit - 1].Id.ToString(System.Globalization.CultureInfo.InvariantCulture) : null,
        };
    }
}

/// <summary>Raw audit and local profile reads for Admin (API_CONTRACT s4.15).</summary>
public sealed class AuditRead(EqDbContext db)
{
    public async Task<object> AuditAsync(string? entityType, string? entityId, Guid? equipmentId, string? action, long? before, int limit, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var q = db.AuditEntries.AsNoTracking().AsQueryable();
        if (!string.IsNullOrEmpty(entityType)) q = q.Where(a => a.EntityType == entityType);
        if (!string.IsNullOrEmpty(entityId)) q = q.Where(a => a.EntityId == entityId);
        if (equipmentId is { } eq) q = q.Where(a => a.EquipmentId == eq);
        if (!string.IsNullOrEmpty(action)) q = q.Where(a => a.Action.StartsWith(action));
        if (before is { } b) q = q.Where(a => a.Id < b);
        var rows = await q.OrderByDescending(a => a.Id).Take(limit + 1).ToListAsync(ct);
        var names = await db.UserProfiles.AsNoTracking().ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        return new
        {
            items = rows.Take(limit).Select(a => new
            {
                id = a.Id, occurredUtc = a.OccurredUtc, action = a.Action, entityType = a.EntityType, entityId = a.EntityId, equipmentId = a.EquipmentId,
                actor = a.ActorProfileId is { } by ? new { profileId = by, displayName = names.GetValueOrDefault(by, "Unknown profile") } : null,
                reason = a.Reason, before = a.BeforeJson, after = a.AfterJson, correlationId = a.CorrelationId,
            }),
            nextCursor = rows.Count > limit ? rows[limit - 1].Id.ToString(System.Globalization.CultureInfo.InvariantCulture) : null,
        };
    }

    public async Task<object> ProfilesAsync(bool? active, CancellationToken ct)
    {
        var q = db.UserProfiles.AsNoTracking().Include(p => p.Roles).AsQueryable();
        if (active is { } a) q = q.Where(p => p.IsActive == a);
        var rows = await q.OrderBy(p => p.NormalizedUserName).ToListAsync(ct);
        return rows.Select(p => new { profileId = p.ProfileId, userName = p.UserName, displayName = p.DisplayName, active = p.IsActive, roles = p.Roles.Select(r => r.RoleCode).Order(), updatedUtc = p.UpdatedUtc });
    }
}
