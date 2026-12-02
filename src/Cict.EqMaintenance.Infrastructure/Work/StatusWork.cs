using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>
/// Persistent manual operational status (S03, S21; DATA_CONTRACT s3.7, s4.2; API_CONTRACT s4.3, s4.17). Exactly Ready for OPS and
/// Isolated; every change is an explicit authorized manual command with actor, UTC instant, reason (required for Isolated) and an
/// optional related job whose scope includes the equipment. The value persists until the next manual command: there is no expiry,
/// automatic source, job-driven change or Back to automatic. Duration starts at the recorded current event only.
/// </summary>
public sealed class StatusWork(EqDbContext db, IClock clock)
{
    public Task LockAsync(Guid equipmentId, CancellationToken ct) => Locks.EquipmentAsync(db, equipmentId, ct);

    private static long Seconds(DateTime from, DateTime to) => (long)Math.Max(0, (to - from).TotalSeconds);

    // The former fixture initializer wrote this exact system reason. Keep the event and its audit intact.
    internal static string? DisplayReason(OperationalStatusChange? change) =>
        change is { Kind: "initialization", RecordedByProfileId: null, Reason: "Synthetic fixture: isolated for development tests" }
            ? "Isolated for development testing"
            : change?.Reason;

    public async Task<CommandOutcome> ChangeAsync(ActorContext actor, Guid equipmentId, ChangeStatus body, CancellationToken ct)
    {
        var e = await db.Equipment.SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        if (!OperationalStatuses.IsValid(body.Status))
            throw EqProblemException.Unprocessable("invalid_status", "Choose Ready for OPS or Isolated explicitly; other or legacy values are not current statuses.");
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment takes no status change.");
        var expected = body.ExpectedCurrentStatusChangeId ?? throw new EqProblemException(400, "version_required", "expectedCurrentStatusChangeId is required.");
        if (expected != e.CurrentStatusChangeId)
            throw EqProblemException.Conflict("status_changed", "The status was changed by someone else. Reload and review before changing it.", await SummaryAsync(e, ct));
        if (body.Status == e.CurrentStatus) throw EqProblemException.Unprocessable("status_unchanged", "The equipment already has this status.");
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out var re);
        if (re is not null) throw EqProblemException.Validation("reason", re);
        if (body.Status == OperationalStatuses.Isolated && reason is null) throw EqProblemException.Unprocessable("reason_required", "A reason is required for Isolated.");
        Job? related = null;
        if (body.RelatedJobId is { } jid)
        {
            related = await db.Jobs.AsNoTracking().SingleOrDefaultAsync(j => j.Id == jid, ct) ?? throw EqProblemException.Validation("relatedJobId", "Unknown special job.");
            var typeCode = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
            var inScope = related.EquipmentId == e.Id || (related.EquipmentId is null && related.EquipmentTypeCode == typeCode);
            if (!inScope) throw EqProblemException.Validation("relatedJobId", "The related job's scope does not include this equipment.");
            if (related.IsCancelled) throw EqProblemException.Validation("relatedJobId", "A cancelled job cannot be the related job.");
        }
        var now = clock.UtcNow;
        var last = await db.OperationalStatusChanges.Where(c => c.EquipmentId == equipmentId).OrderByDescending(c => c.Sequence).FirstAsync(ct);
        var change = new OperationalStatusChange
        {
            Id = Guid.CreateVersion7(), EquipmentId = equipmentId, Sequence = last.Sequence + 1, Status = body.Status!, PreviousStatus = e.CurrentStatus,
            PreviousChangeId = e.CurrentStatusChangeId, Reason = reason, RelatedJobId = related?.Id, Kind = "change", EffectiveUtc = now, RecordedByProfileId = actor.ProfileId,
        };
        db.OperationalStatusChanges.Add(change);
        await db.SaveChangesAsync(ct);
        var before = new { status = e.CurrentStatus, changeId = e.CurrentStatusChangeId, sinceUtc = e.CurrentStatusSinceUtc };
        e.CurrentStatus = change.Status; e.CurrentStatusChangeId = change.Id; e.CurrentStatusSinceUtc = now; e.LastActivityUtc = now;
        AuditLog.Add(db, actor, now, "status.change", "OperationalStatusChange", change.Id.ToString(), e.Id, reason: reason, before: before,
            after: new { status = change.Status, changeId = change.Id, relatedJob = related?.Number, source = "manual" });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, new { status = await SummaryAsync(e, ct), @event = await EventViewAsync(change, null, ct) });
    }

    // ================================================================ reads
    public async Task<object> SummaryAsync(Equipment e, CancellationToken ct)
    {
        var change = e.CurrentStatusChangeId is { } cid ? await db.OperationalStatusChanges.AsNoTracking().SingleOrDefaultAsync(c => c.Id == cid, ct) : null;
        var name = change?.RecordedByProfileId is { } by ? await db.UserProfiles.AsNoTracking().Where(p => p.ProfileId == by).Select(p => p.DisplayName).SingleOrDefaultAsync(ct) : null;
        var job = change?.RelatedJobId is { } jid ? await db.Jobs.AsNoTracking().Where(j => j.Id == jid).Select(j => new { id = j.Id, number = j.Number, title = j.Title }).SingleOrDefaultAsync(ct) : null;
        return Summary(e, change, name, job);
    }

    private object Summary(Equipment e, OperationalStatusChange? change, string? changedBy, object? relatedJob) => new
    {
        current = e.CurrentStatus, sinceUtc = e.CurrentStatusSinceUtc, currentChangeId = e.CurrentStatusChangeId, reason = DisplayReason(change), relatedJob,
        changedBy = change?.RecordedByProfileId is { } by ? new { profileId = by, displayName = changedBy ?? "Unknown profile" } : null,
        durationSeconds = Seconds(e.CurrentStatusSinceUtc, clock.UtcNow), source = "manual",
    };

    private async Task<object> EventViewAsync(OperationalStatusChange c, DateTime? until, CancellationToken ct)
    {
        var name = c.RecordedByProfileId is { } by ? await db.UserProfiles.AsNoTracking().Where(p => p.ProfileId == by).Select(p => p.DisplayName).SingleOrDefaultAsync(ct) : null;
        var job = c.RelatedJobId is { } jid ? await db.Jobs.AsNoTracking().Where(j => j.Id == jid).Select(j => new { id = j.Id, number = j.Number, title = j.Title }).SingleOrDefaultAsync(ct) : null;
        return EventView(c, until, name, job);
    }

    private object EventView(OperationalStatusChange c, DateTime? until, string? actorName, object? job) => new
    {
        id = c.Id, sequence = c.Sequence, kind = c.Kind, status = c.Status, previousStatus = c.PreviousStatus, reason = DisplayReason(c), relatedJob = job,
        effectiveUtc = c.EffectiveUtc, effectiveOn = BusinessDate.Text(BusinessDate.Of(c.EffectiveUtc)),
        recordedBy = c.RecordedByProfileId is { } by ? new { profileId = by, displayName = actorName ?? "Unknown profile" } : null,
        current = until is null, endedUtc = until, durationSeconds = Seconds(c.EffectiveUtc, until ?? clock.UtcNow),
        legacy = !OperationalStatuses.IsValid(c.Status), // archived legacy values (none are written by this app) are labelled, never current choices
    };

    public async Task<object> HistoryAsync(Guid equipmentId, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        var changes = await db.OperationalStatusChanges.AsNoTracking().Where(c => c.EquipmentId == equipmentId).OrderBy(c => c.Sequence).ToListAsync(ct);
        var views = await ViewsAsync(changes, ct);
        return new { equipment = new { id = e.Id, code = e.Code, lifecycle = e.Lifecycle }, status = await SummaryAsync(e, ct), events = views.Select(v => v.View).Reverse() };
    }

    private async Task<List<(Guid Id, object View)>> ViewsAsync(List<OperationalStatusChange> ordered, CancellationToken ct)
    {
        var names = await db.UserProfiles.AsNoTracking().Where(p => ordered.Select(c => c.RecordedByProfileId).Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        var jobIds = ordered.Where(c => c.RelatedJobId != null).Select(c => c.RelatedJobId!.Value).ToList();
        var jobs = await db.Jobs.AsNoTracking().Where(j => jobIds.Contains(j.Id)).ToDictionaryAsync(j => j.Id, j => (object)new { id = j.Id, number = j.Number, title = j.Title }, ct);
        var next = ordered.GroupBy(c => c.EquipmentId).SelectMany(g => g.OrderBy(c => c.Sequence).Zip(g.OrderBy(c => c.Sequence).Skip(1).Select(n => (DateTime?)n.EffectiveUtc).Append(null)))
            .ToDictionary(x => x.First.Id, x => x.Second);
        return ordered.Select(c => (c.Id, EventView(c, next[c.Id], c.RecordedByProfileId is { } by ? names.GetValueOrDefault(by) : null, c.RelatedJobId is { } j ? jobs.GetValueOrDefault(j) : null))).ToList();
    }

    /// <summary>Equipment identity list for the EQ tabs' selectors (code, type, lifecycle, current status; no work records).</summary>
    public async Task<object> EquipmentListAsync(string? type, string? lifecycle, string? q, CancellationToken ct)
    {
        if (lifecycle is not (null or "active" or "retired" or "all")) throw EqProblemException.Validation("lifecycle", "active, retired or all.");
        var query = db.Equipment.AsNoTracking();
        if ((lifecycle ?? "active") != "all") query = query.Where(e => e.Lifecycle == (lifecycle ?? "active"));
        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(e => db.EquipmentTypes.Any(t => t.Id == e.EquipmentTypeId && t.Code == type));
        if (!string.IsNullOrWhiteSpace(q)) { var u = q.Trim().ToUpperInvariant(); query = query.Where(e => e.NormalizedCode.Contains(u)); }
        var items = await query.OrderBy(e => e.NormalizedCode).Take(1000).ToListAsync(ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Code, ct);
        var models = await db.EquipmentModels.AsNoTracking().ToDictionaryAsync(m => m.Id, m => m.Code, ct);
        var ids = items.Select(e => e.Id).ToArray();
        var workbookAssets = (await Imports.PartWorkbookImporter.WorkbookEquipment(db).Where(id => ids.Contains(id)).ToListAsync(ct)).ToHashSet();
        return new
        {
            items = items.Select(e => new
            {
                id = e.Id, code = e.Code, name = e.Name, type = types[e.EquipmentTypeId], lifecycle = e.Lifecycle,
                usesWorkbookRegister = workbookAssets.Contains(e.Id),
                model = e.EquipmentModelId is { } m ? models[m] : null, commissionedOn = BusinessDate.Text(e.CommissionedOn),
                status = new { current = e.CurrentStatus, sinceUtc = e.CurrentStatusSinceUtc, currentChangeId = e.CurrentStatusChangeId },
            }),
        };
    }

    /// <summary>One current status per active equipment (EQ Jobs > EQ status). Isolated first, then by code.</summary>
    public async Task<object> BoardAsync(string? type, string? q, CancellationToken ct)
    {
        var query = db.Equipment.AsNoTracking().Where(e => e.Lifecycle == Lifecycles.Active);
        if (!string.IsNullOrWhiteSpace(type)) query = query.Where(e => db.EquipmentTypes.Any(t => t.Id == e.EquipmentTypeId && t.Code == type));
        if (!string.IsNullOrWhiteSpace(q)) { var u = q.Trim().ToUpperInvariant(); query = query.Where(e => e.NormalizedCode.Contains(u) || (e.Name != null && e.Name.Contains(q.Trim()))); }
        var items = await query.OrderBy(e => e.NormalizedCode).ToListAsync(ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Code, ct);
        var changeIds = items.Where(e => e.CurrentStatusChangeId != null).Select(e => e.CurrentStatusChangeId!.Value).ToList();
        var changes = await db.OperationalStatusChanges.AsNoTracking().Where(c => changeIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        var names = await db.UserProfiles.AsNoTracking().Where(p => changes.Values.Select(c => c.RecordedByProfileId).Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        var jobIds = changes.Values.Where(c => c.RelatedJobId != null).Select(c => c.RelatedJobId!.Value).ToList();
        var jobs = await db.Jobs.AsNoTracking().Where(j => jobIds.Contains(j.Id)).ToDictionaryAsync(j => j.Id, j => (object)new { id = j.Id, number = j.Number, title = j.Title }, ct);
        var rows = items.Select(e =>
        {
            var c = e.CurrentStatusChangeId is { } cid ? changes.GetValueOrDefault(cid) : null;
            return new
            {
                equipment = new { id = e.Id, code = e.Code, name = e.Name, type = types[e.EquipmentTypeId] },
                status = Summary(e, c, c?.RecordedByProfileId is { } by ? names.GetValueOrDefault(by) : null, c?.RelatedJobId is { } j ? jobs.GetValueOrDefault(j) : null),
                isolated = e.CurrentStatus == OperationalStatuses.Isolated,
            };
        }).OrderByDescending(r => r.isolated).ThenBy(r => r.equipment.code, StringComparer.OrdinalIgnoreCase).ToList();
        return new
        {
            items = rows,
            counts = new { active = rows.Count, readyForOps = rows.Count(r => !r.isolated), isolated = rows.Count(r => r.isolated) },
            generatedUtc = clock.UtcNow,
        };
    }

    public async Task<object> ChangesAsync(Guid? equipmentId, string? type, DateOnly? from, DateOnly? to, int limit, string? cursor, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var offset = 0;
        if (cursor is { Length: > 0 } && (!int.TryParse(cursor, NumberStyles.None, CultureInfo.InvariantCulture, out offset) || offset < 0))
            throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.");
        var q = db.OperationalStatusChanges.AsNoTracking().AsQueryable();
        if (equipmentId is { } eid) q = q.Where(c => c.EquipmentId == eid);
        if (!string.IsNullOrWhiteSpace(type)) q = q.Where(c => db.Equipment.Any(e => e.Id == c.EquipmentId && db.EquipmentTypes.Any(t => t.Id == e.EquipmentTypeId && t.Code == type)));
        if (from is { } f) { var fu = f.ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes); q = q.Where(c => c.EffectiveUtc >= fu); }
        if (to is { } t2) { var tu = t2.AddDays(1).ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes); q = q.Where(c => c.EffectiveUtc < tu); }
        var total = await q.CountAsync(ct);
        var page = await q.OrderByDescending(c => c.EffectiveUtc).ThenByDescending(c => c.Sequence).Skip(offset).Take(limit).ToListAsync(ct);
        // Durations need each event's successor, so load the full sequences of the equipment on this page.
        var eqIds = page.Select(c => c.EquipmentId).Distinct().ToList();
        var all = await db.OperationalStatusChanges.AsNoTracking().Where(c => eqIds.Contains(c.EquipmentId)).OrderBy(c => c.Sequence).ToListAsync(ct);
        var views = (await ViewsAsync(all, ct)).ToDictionary(v => v.Id, v => v.View);
        var codes = await db.Equipment.AsNoTracking().Where(e => eqIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, e => e.Code, ct);
        return new
        {
            items = page.Select(c => new { equipment = new { id = c.EquipmentId, code = codes[c.EquipmentId] }, @event = views[c.Id] }),
            nextCursor = offset + page.Count < total ? (offset + page.Count).ToString(CultureInfo.InvariantCulture) : null, total,
        };
    }
}
