using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

public sealed record HistoryFilter(string Scope, Guid? TargetId, bool IncludeCancelled, DateOnly? From, DateOnly? To, IReadOnlyList<string>? Kinds, int Limit, string? Cursor);

/// <summary>
/// Scoped, de-duplicated maintenance history for the EQ Jobs tab (API_CONTRACT s4.6, DATA_CONTRACT s9; HIS01-HIS04, JOB03). Always
/// anchored to one equipment item: the target must be one of its own instances or positions (422 target_not_in_equipment), so a
/// same-coded or same-named component of another equipment item never contributes. A main or sub scope includes work targeted at it
/// and at its descendants plus every job holding a committed line below it; a part scope is exact-position history. Each job appears
/// once, with only its lines inside the scope. Repair/replacement work, job progression (per-job timeline), installation events
/// and operational-status changes are separate sections. An empty result is "No work recorded", never a health or originality claim.
/// The crane view never calls this (DATA s18.1).
/// </summary>
public sealed class HistoryQuery(EqDbContext db, JobWork jobs, StatusWork status)
{
    public static readonly IReadOnlyList<string> Scopes = [TargetLevels.Equipment, TargetLevels.Main, TargetLevels.Sub, TargetLevels.Part];

    public async Task<object> HistoryAsync(Guid equipmentId, HistoryFilter f, CancellationToken ct)
    {
        if (!Scopes.Contains(f.Scope)) throw EqProblemException.Validation("scope", "equipment, main, sub or part.");
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        var typeCode = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        var limit = Math.Clamp(f.Limit, 1, 200);
        var offset = 0;
        if (f.Cursor is { Length: > 0 } && (!int.TryParse(f.Cursor, NumberStyles.None, CultureInfo.InvariantCulture, out offset) || offset < 0))
            throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.");

        // ---- resolve the target inside this equipment (unknown and foreign ids are refused alike)
        Guid? mainId = null, subId = null, partId = null;
        var crumbs = new List<object> { new { level = "equipment", id = e.Id, code = e.Code, name = e.Name ?? e.Code } };
        PartPosition? part = null;
        if (f.Scope != TargetLevels.Equipment)
        {
            if (f.TargetId is not { } target) throw EqProblemException.Validation("targetId", "Required for this scope.");
            var mismatch = EqProblemException.Unprocessable("target_not_in_equipment", "The selected component does not belong to this equipment item.");
            switch (f.Scope)
            {
                case TargetLevels.Main:
                    var m = await db.MainMechanismInstances.AsNoTracking().SingleOrDefaultAsync(x => x.Id == target, ct);
                    if (m is null || m.EquipmentId != equipmentId) throw mismatch;
                    mainId = m.Id;
                    break;
                case TargetLevels.Sub:
                    var s = await db.SubMechanismInstances.AsNoTracking().SingleOrDefaultAsync(x => x.Id == target, ct);
                    if (s is null || s.EquipmentId != equipmentId) throw mismatch;
                    (mainId, subId) = (s.MainInstanceId, s.Id);
                    break;
                default:
                    part = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == target, ct);
                    if (part is null || part.EquipmentId != equipmentId) throw mismatch;
                    (mainId, subId, partId) = (part.MainInstanceId, part.SubInstanceId, part.Id);
                    break;
            }
            if (mainId is { } mi)
            {
                var mm = await (from x in db.MainMechanismInstances join d in db.MainMechanismDefinitions on x.MainDefinitionId equals d.Id where x.Id == mi select new { d.Code, d.Name }).SingleAsync(ct);
                crumbs.Add(new { level = "main", id = mi, code = mm.Code, name = mm.Name });
            }
            if (subId is { } si)
            {
                var ss = await (from x in db.SubMechanismInstances join d in db.SubMechanismDefinitions on x.SubDefinitionId equals d.Id where x.Id == si select new { d.Code, d.Name }).SingleAsync(ct);
                crumbs.Add(new { level = "sub", id = si, code = ss.Code, name = ss.Name ?? ss.Code });
            }
            if (part is not null) crumbs.Add(new { level = "part", id = part.Id, code = (string?)null, name = part.DisplayName, semanticKey = part.SemanticKey });
        }

        // ---- lines inside the scope (committed and voided; voided ones are shown as superseded, never counted as matching)
        var lineScope = db.ReplacementLines.AsNoTracking().Where(l => l.EquipmentId == equipmentId);
        lineScope = f.Scope switch
        {
            TargetLevels.Main => lineScope.Where(l => db.PartPositions.Any(p => p.Id == l.PartPositionId && p.MainInstanceId == mainId)),
            TargetLevels.Sub => lineScope.Where(l => db.PartPositions.Any(p => p.Id == l.PartPositionId && p.SubInstanceId == subId)),
            TargetLevels.Part => lineScope.Where(l => l.PartPositionId == partId),
            _ => lineScope,
        };
        var committedScope = lineScope.Where(l => l.State == LineStates.Committed);

        // ---- jobs in scope, each once (DATA s9 table)
        var q = db.Jobs.AsNoTracking();
        var active = e.Lifecycle == Lifecycles.Active;
        q = f.Scope switch
        {
            // Equipment: its own jobs, the type-wide jobs that include it while active (U1-C51), and any job holding a committed
            // line at one of its positions (so a retired item keeps its shared history).
            TargetLevels.Equipment => q.Where(j => j.EquipmentId == equipmentId || (active && j.EquipmentTypeCode == typeCode) || committedScope.Any(l => l.JobId == j.Id)),
            TargetLevels.Main => q.Where(j => j.MainInstanceId == mainId || committedScope.Any(l => l.JobId == j.Id)),
            TargetLevels.Sub => q.Where(j => j.SubInstanceId == subId || committedScope.Any(l => l.JobId == j.Id)),
            _ => q.Where(j => j.PartPositionId == partId || committedScope.Any(l => l.JobId == j.Id)),
        };
        if (!f.IncludeCancelled) q = q.Where(j => !j.IsCancelled);
        if (f.Kinds is { Count: > 0 } kinds) q = q.Where(j => kinds.Contains(j.Kind));

        var openQ = q.Where(j => j.WorkStatus != WorkStatuses.Completed);
        if (f.From is { } of) { var fromUtc = of.ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes); openQ = openQ.Where(j => j.CreatedUtc >= fromUtc); }
        if (f.To is { } ot) { var toUtc = ot.AddDays(1).ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes); openQ = openQ.Where(j => j.CreatedUtc < toUtc); }
        var completedQ = q.Where(j => j.WorkStatus == WorkStatuses.Completed);
        if (f.From is { } cf) completedQ = completedQ.Where(j => j.CompletedOn >= cf);
        if (f.To is { } cto) completedQ = completedQ.Where(j => j.CompletedOn <= cto);

        var open = await openQ.OrderBy(j => j.PlannedOn == null).ThenBy(j => j.PlannedOn).ThenBy(j => j.CreatedUtc).ThenBy(j => j.Id).Take(500).ToListAsync(ct);
        var completedTotal = await completedQ.CountAsync(ct);
        var completed = await completedQ.OrderByDescending(j => j.CompletedOn).ThenByDescending(j => j.CompletedUtc).ThenBy(j => j.Id).Skip(offset).Take(limit).ToListAsync(ct);

        var jobIds = open.Concat(completed).Select(j => j.Id).ToList();
        var matching = (await lineScope.Where(l => jobIds.Contains(l.JobId)).Select(l => l.Id).ToListAsync(ct)).ToHashSet();
        var openViews = await jobs.ViewsAsync(open, true, ct, matching);
        var completedViews = await jobs.ViewsAsync(completed, true, ct, matching);

        // ---- other sections
        object? position = null;
        var installationEventCount = 0;
        if (part is not null)
        {
            var installations = await jobs.PositionInstallationsAsync(equipmentId, part.Id, ct);
            installationEventCount = await db.InstallationEvents.CountAsync(x => x.PartPositionId == part.Id, ct);
            position = installations;
        }
        object? statusSection = f.Scope == TargetLevels.Equipment ? await status.HistoryAsync(equipmentId, ct) : null;
        var empty = open.Count == 0 && completedTotal == 0 && installationEventCount == 0;

        return new
        {
            // Echoed so the client can drop an out-of-order answer for a previous selection (HIS05).
            equipmentId, scope = f.Scope, targetId = f.TargetId,
            equipment = new { id = e.Id, code = e.Code, name = e.Name, type = typeCode, lifecycle = e.Lifecycle },
            target = new { level = f.Scope, breadcrumb = crumbs, isMajorSparePart = part?.IsMajorSparePart ?? false, positionState = part?.State },
            filters = new { includeCancelled = f.IncludeCancelled, from = BusinessDate.Text(f.From), to = BusinessDate.Text(f.To), kind = f.Kinds },
            counts = new { openJobs = open.Count, completedJobs = completedTotal, installationEvents = installationEventCount },
            openJobs = openViews,
            completedJobs = new { items = completedViews, nextCursor = offset + completed.Count < completedTotal ? (offset + completed.Count).ToString(CultureInfo.InvariantCulture) : null, total = completedTotal },
            // Part scope: current installation(s) and every installation event at the exact position, voided ones marked (HIS03).
            position,
            installationEvents = part is null ? null : (object?)((dynamic)position!).events,
            // Equipment scope: the manual operational-status history (separate from job progression).
            statusChanges = statusSection is null ? null : (object?)((dynamic)statusSection).events,
            status = statusSection is null ? null : (object?)((dynamic)statusSection).status,
            emptyState = empty ? "noWorkRecorded" : null,
        };
    }
}
