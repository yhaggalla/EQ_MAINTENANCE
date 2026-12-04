using System.Globalization;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>Filters of GET /jobs and /jobs/board-counts (API_CONTRACT s4.7).</summary>
public sealed record JobFilter(IReadOnlyList<string>? Status, bool IncludeCancelled, Guid? EquipmentId, string? Type, IReadOnlyList<string>? Kind, string? MainCode,
    string? SubCode, string? TargetLevel, string? DateField, DateOnly? From, DateOnly? To, string? Q, bool Mine, string? Display);

public sealed partial class JobWork
{
    // ================================================================ queries
    private IQueryable<Job> Filtered(JobFilter f, Guid caller, bool applyStatus)
    {
        var q = db.Jobs.AsNoTracking();
        if (!f.IncludeCancelled) q = q.Where(j => !j.IsCancelled);
        if (applyStatus && f.Status is { Count: > 0 } st) q = q.Where(j => st.Contains(j.WorkStatus));
        if (f.EquipmentId is { } eid)
        {
            // The equipment's own jobs plus the type-wide jobs that currently include it (U1-C51); each job once.
            var typeCode = (from e in db.Equipment join t in db.EquipmentTypes on e.EquipmentTypeId equals t.Id where e.Id == eid && e.Lifecycle == Lifecycles.Active select t.Code);
            q = q.Where(j => j.EquipmentId == eid || (j.EquipmentTypeCode != null && typeCode.Contains(j.EquipmentTypeCode)));
        }
        if (!string.IsNullOrWhiteSpace(f.Type))
        {
            var typeIds = db.EquipmentTypes.Where(t => t.Code == f.Type).Select(t => t.Id);
            q = q.Where(j => j.EquipmentTypeCode == f.Type || db.Equipment.Any(e => e.Id == j.EquipmentId && typeIds.Contains(e.EquipmentTypeId)));
        }
        if (f.Kind is { Count: > 0 } kinds) q = q.Where(j => kinds.Contains(j.Kind));
        if (!string.IsNullOrWhiteSpace(f.TargetLevel)) q = q.Where(j => j.TargetLevel == f.TargetLevel);
        if (!string.IsNullOrWhiteSpace(f.MainCode))
        {
            // Jobs targeting that main definition or holding committed lines below it (DATA s9); equipment-level jobs are not copied in (JOB03).
            var mains = from m in db.MainMechanismInstances join d in db.MainMechanismDefinitions on m.MainDefinitionId equals d.Id where d.Code == f.MainCode select m.Id;
            q = q.Where(j => (j.MainInstanceId != null && mains.Contains(j.MainInstanceId.Value))
                || db.ReplacementLines.Any(l => l.JobId == j.Id && l.State == LineStates.Committed && db.PartPositions.Any(p => p.Id == l.PartPositionId && mains.Contains(p.MainInstanceId))));
        }
        if (!string.IsNullOrWhiteSpace(f.SubCode))
        {
            var subs = from s in db.SubMechanismInstances join d in db.SubMechanismDefinitions on s.SubDefinitionId equals d.Id where d.Code == f.SubCode select s.Id;
            q = q.Where(j => (j.SubInstanceId != null && subs.Contains(j.SubInstanceId.Value))
                || db.ReplacementLines.Any(l => l.JobId == j.Id && l.State == LineStates.Committed && db.PartPositions.Any(p => p.Id == l.PartPositionId && subs.Contains(p.SubInstanceId))));
        }
        if (f.Mine) q = q.Where(j => j.CreatedByProfileId == caller);
        if (f.Display == "shown") q = q.Where(j => j.ShowOnDashboard);
        else if (f.Display == "hidden") q = q.Where(j => !j.ShowOnDashboard);
        if (f.From is not null || f.To is not null)
        {
            var from = f.From ?? DateOnly.MinValue;
            var to = f.To ?? DateOnly.MaxValue;
            switch (f.DateField)
            {
                case "planned": q = q.Where(j => j.PlannedOn >= from && j.PlannedOn <= to); break;
                case "completed": q = q.Where(j => j.CompletedOn >= from && j.CompletedOn <= to); break;
                default:
                    var fromUtc = from == DateOnly.MinValue ? DateTime.MinValue : from.ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes);
                    var toUtc = to == DateOnly.MaxValue ? DateTime.MaxValue : to.AddDays(1).ToDateTime(TimeOnly.MinValue).AddMinutes(-BusinessDate.ColomboOffsetMinutes);
                    q = q.Where(j => j.CreatedUtc >= fromUtc && j.CreatedUtc < toUtc);
                    break;
            }
        }
        if (!string.IsNullOrWhiteSpace(f.Q))
        {
            var needle = f.Q.Trim();
            var upper = needle.ToUpperInvariant();
            q = q.Where(j => j.Number.Contains(needle) || j.Title.Contains(needle) || (j.Description != null && j.Description.Contains(needle))
                || db.Equipment.Any(e => e.Id == j.EquipmentId && e.NormalizedCode.Contains(upper))
                || (j.PartPositionId != null && db.PartPositions.Any(p => p.Id == j.PartPositionId && p.DisplayName.Contains(needle))));
        }
        return q;
    }

    public async Task<object> ListAsync(JobFilter f, Guid caller, int limit, string? cursor, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var offset = 0;
        if (cursor is { Length: > 0 } && (!int.TryParse(cursor, NumberStyles.None, CultureInfo.InvariantCulture, out offset) || offset < 0))
            throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.");
        var q = Filtered(f, caller, true);
        var total = await q.CountAsync(ct);
        var jobs = await q.OrderByDescending(j => j.UpdatedUtc).ThenByDescending(j => j.Number).Skip(offset).Take(limit).ToListAsync(ct);
        var views = await ViewsAsync(jobs, false, ct);
        return new { items = views, nextCursor = offset + jobs.Count < total ? (offset + jobs.Count).ToString(CultureInfo.InvariantCulture) : null, total };
    }

    public async Task<object> BoardCountsAsync(JobFilter f, Guid caller, CancellationToken ct)
    {
        var all = Filtered(f with { IncludeCancelled = true }, caller, false);
        var rows = await all.GroupBy(j => new { j.WorkStatus, j.IsCancelled }).Select(g => new { g.Key.WorkStatus, g.Key.IsCancelled, n = g.Count() }).ToListAsync(ct);
        int N(string s) => rows.Where(r => !r.IsCancelled && r.WorkStatus == s).Sum(r => r.n);
        // Cancelled jobs are a separate marker: never in the three work columns and never counted Completed (JOB12).
        return new { pending = N(WorkStatuses.Pending), current = N(WorkStatuses.Current), completed = N(WorkStatuses.Completed), cancelled = rows.Where(r => r.IsCancelled).Sum(r => r.n) };
    }

    public async Task<object> DetailAsync(Guid id, CancellationToken ct)
    {
        var job = await db.Jobs.AsNoTracking().SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The special job was not found.");
        return (await ViewsAsync([job], true, ct))[0];
    }

    // ================================================================ view builder
    /// <param name="matching">
    /// P08 scoped history (DATA s9): the replacement lines inside the selected scope. When given, each job also carries
    /// <c>matchingLines</c> (its committed lines in the scope) and <c>supersededLines</c> (its voided lines in the scope, kept readable).
    /// </param>
    internal async Task<List<object>> ViewsAsync(List<Job> jobs, bool detail, CancellationToken ct, IReadOnlySet<Guid>? matching = null)
    {
        if (jobs.Count == 0) return [];
        var jobIds = jobs.Select(j => j.Id).ToList();
        var equipmentIds = jobs.Where(j => j.EquipmentId != null).Select(j => j.EquipmentId!.Value).ToList();
        var lines = await db.ReplacementLines.AsNoTracking().Where(l => jobIds.Contains(l.JobId)).ToListAsync(ct);
        equipmentIds.AddRange(lines.Select(l => l.EquipmentId));
        var equipment = await db.Equipment.AsNoTracking().Where(e => equipmentIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        var mainIds = jobs.Where(j => j.MainInstanceId != null).Select(j => j.MainInstanceId!.Value).ToList();
        var subIds = jobs.Where(j => j.SubInstanceId != null).Select(j => j.SubInstanceId!.Value).ToList();
        var positionIds = jobs.Where(j => j.PartPositionId != null).Select(j => j.PartPositionId!.Value).Concat(lines.Select(l => l.PartPositionId)).Distinct().ToList();
        var positions = await db.PartPositions.AsNoTracking().Where(p => positionIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id, ct);
        subIds.AddRange(positions.Values.Select(p => p.SubInstanceId));
        mainIds.AddRange(positions.Values.Select(p => p.MainInstanceId));
        var mains = await db.MainMechanismInstances.AsNoTracking().Where(m => mainIds.Contains(m.Id)).ToDictionaryAsync(m => m.Id, ct);
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => subIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, ct);
        var mainDefs = await db.MainMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        var events = new List<JobStatusEvent>();
        var corrections = new List<JobCorrection>();
        var installs = new Dictionary<Guid, Installation>();
        var instEvents = new Dictionary<Guid, InstallationEvent>();
        var spare = new Dictionary<Guid, object>();
        if (detail)
        {
            events = await db.JobStatusEvents.AsNoTracking().Where(e => jobIds.Contains(e.JobId)).OrderBy(e => e.OccurredUtc).ToListAsync(ct);
            corrections = await db.JobCorrections.AsNoTracking().Where(c => jobIds.Contains(c.JobId)).OrderBy(c => c.Number).ToListAsync(ct);
            var evIds = lines.Where(l => l.InstallationEventId != null).Select(l => l.InstallationEventId!.Value).ToList();
            instEvents = await db.InstallationEvents.AsNoTracking().Where(e => evIds.Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
            var instIds = instEvents.Values.SelectMany(e => new[] { e.InstalledInstallationId, e.RemovedInstallationId }).Where(x => x != null).Select(x => x!.Value).ToList();
            installs = await db.Installations.AsNoTracking().Where(i => instIds.Contains(i.Id)).ToDictionaryAsync(i => i.Id, ct);
            var designated = lines.Where(l => l.State == LineStates.Committed && positions.TryGetValue(l.PartPositionId, out var pp) && pp.IsMajorSparePart).Select(l => l.PartPositionId).Distinct().ToList();
            foreach (var row in await register.RowsForPositionsAsync(designated, ct)) spare[row.PositionId] = row.View;
        }
        // P08: work evidence (JobAttachment). Counts on every view; metadata (no storage key) on the detail view.
        var attachments = await db.JobAttachments.AsNoTracking().Where(a => jobIds.Contains(a.JobId)).OrderBy(a => a.UploadedUtc).ThenBy(a => a.Id).ToListAsync(ct);
        var attachmentViews = detail && attachments.Count > 0 ? await evidence.ViewsAsync(attachments, ct) : [];
        var actorIds = jobs.SelectMany(j => new[] { (Guid?)j.CreatedByProfileId, j.CompletedByProfileId, j.CancelledByProfileId }).Concat(events.Select(e => (Guid?)e.ActorProfileId)).Concat(corrections.Select(c => (Guid?)c.ActorProfileId))
            .Where(x => x != null).Select(x => x!.Value).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(p => actorIds.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        object? Actor(Guid? id) => id is { } a ? new { profileId = a, displayName = names.GetValueOrDefault(a, "Unknown profile") } : null;
        var members = new Dictionary<string, List<object>>();
        if (detail)
            foreach (var code in jobs.Where(j => j.EquipmentTypeCode != null).Select(j => j.EquipmentTypeCode!).Distinct())
            {
                var typeId = types.Values.Single(t => t.Code == code).Id;
                members[code] = (await db.Equipment.AsNoTracking().Where(e => e.EquipmentTypeId == typeId && e.Lifecycle == Lifecycles.Active).OrderBy(e => e.NormalizedCode).Select(e => new { e.Id, e.Code }).ToListAsync(ct))
                    .Select(e => (object)new { id = e.Id, code = e.Code }).ToList();
            }

        object EquipmentRef(Guid id) { var e = equipment[id]; return new { id = e.Id, code = e.Code, type = types[e.EquipmentTypeId].Code }; }

        object TargetRef(Job j)
        {
            var crumbs = new List<object>();
            if (j.EquipmentId is { } eid) crumbs.Add(new { level = "equipment", id = eid, code = equipment[eid].Code, name = equipment[eid].Name ?? equipment[eid].Code });
            else crumbs.Add(new { level = "equipmentType", id = (Guid?)null, code = j.EquipmentTypeCode, name = $"All active {j.EquipmentTypeCode} equipment" });
            if (j.MainInstanceId is { } m && mains.TryGetValue(m, out var mi)) crumbs.Add(new { level = "main", id = m, code = mainDefs[mi.MainDefinitionId].Code, name = mainDefs[mi.MainDefinitionId].Name });
            if (j.SubInstanceId is { } s && subs.TryGetValue(s, out var si)) crumbs.Add(new { level = "sub", id = s, code = subDefs[si.SubDefinitionId].Code, name = subDefs[si.SubDefinitionId].Name ?? subDefs[si.SubDefinitionId].Code });
            if (j.PartPositionId is { } p && positions.TryGetValue(p, out var pp)) crumbs.Add(new { level = "part", id = p, code = (string?)null, name = pp.DisplayName });
            var partState = j.PartPositionId is { } partId ? positions.GetValueOrDefault(partId)?.State : null;
            return new { level = j.TargetLevel, mainInstanceId = j.MainInstanceId, subInstanceId = j.SubInstanceId, partPositionId = j.PartPositionId, partState, breadcrumb = crumbs };
        }

        object PositionRef(PartPosition p) => new
        {
            id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, kind = p.PositionKind, uom = p.Uom,
            subCode = subs.TryGetValue(p.SubInstanceId, out var si) ? subDefs[si.SubDefinitionId].Code : null,
            mainCode = mains.TryGetValue(p.MainInstanceId, out var mi) ? mainDefs[mi.MainDefinitionId].Code : null,
            equipment = EquipmentRef(p.EquipmentId), isMajorSparePart = p.IsMajorSparePart,
        };

        object LineView(ReplacementLine l)
        {
            var ev = l.InstallationEventId is { } eid ? instEvents.GetValueOrDefault(eid) : null;
            var installed = ev?.InstalledInstallationId is { } ii ? installs.GetValueOrDefault(ii) : null;
            var removedInst = ev?.RemovedInstallationId is { } ri ? installs.GetValueOrDefault(ri) : null;
            return new
            {
                id = l.Id, version = Versions.Token(l.RowVersion), state = l.State, position = PositionRef(positions[l.PartPositionId]), mode = l.Mode,
                replacedOn = BusinessDate.Text(l.ReplacedOn),
                removed = new { installation = removedInst is null ? null : InstallationEngine.InstallationView(removedInst), quantity = ev?.RemovedQuantity ?? l.RemovedQuantity, itemKnown = l.RemovedItemKnown, description = l.RemovedItemDescription, serial = l.RemovedItemSerial, unknown = removedInst is null && !l.RemovedItemKnown },
                installed = installed is null ? null : InstallationEngine.InstallationView(installed),
                itemDescription = l.ItemDescription, manufacturer = l.Manufacturer, modelOrPartNumber = l.ModelOrPartNumber, serialNumber = l.SerialNumber,
                quantity = l.Quantity, uom = l.Uom, note = l.Note, conditionRemarks = l.ConditionRemarks, installationEventId = l.InstallationEventId,
                eventSequence = ev?.Sequence, eventVoided = ev?.VoidedUtc is not null, committedUtc = l.CommittedUtc,
                sparePart = l.State == LineStates.Committed ? spare.GetValueOrDefault(l.PartPositionId) : null,
            };
        }

        return jobs.Select(j =>
        {
            var jl = lines.Where(l => l.JobId == j.Id).ToList();
            var summary = new Dictionary<string, object?>
            {
                ["id"] = j.Id, ["number"] = j.Number, ["version"] = Versions.Token(j.RowVersion),
                ["equipment"] = j.EquipmentId is { } eid ? EquipmentRef(eid) : null, ["equipmentTypeCode"] = j.EquipmentTypeCode,
                ["target"] = TargetRef(j), ["kind"] = j.Kind, ["title"] = j.Title, ["workStatus"] = j.WorkStatus, ["isCancelled"] = j.IsCancelled,
                ["priority"] = j.Priority, ["plannedOn"] = BusinessDate.Text(j.PlannedOn),
                ["completedOn"] = j.WorkStatus == WorkStatuses.Completed ? BusinessDate.Text(j.CompletedOn) : null,
                ["responsiblePerson"] = j.ResponsiblePerson, ["createdBy"] = Actor(j.CreatedByProfileId), ["createdUtc"] = j.CreatedUtc, ["createdOn"] = BusinessDate.Text(BusinessDate.Of(j.CreatedUtc)),
                ["updatedUtc"] = j.UpdatedUtc, ["lineCount"] = jl.Count, ["committedLineCount"] = jl.Count(l => l.State == LineStates.Committed),
                ["attachmentCount"] = attachments.Count(a => a.JobId == j.Id && a.State == Domain.Files.AttachmentStates.Active),
                ["progressPercent"] = j.WorkStatus == WorkStatuses.Completed ? 100 : j.ProgressPercent, ["progressUpdatedOn"] = BusinessDate.Text(j.ProgressUpdatedOn), ["progressNote"] = j.ProgressNote,
                ["showOnDashboard"] = j.ShowOnDashboard, ["reopenCount"] = j.ReopenCount,
            };
            if (matching is not null)
            {
                var ordered = jl.Where(l => matching.Contains(l.Id)).OrderBy(l => l.CommittedUtc).ThenBy(l => l.Id).ToList();
                summary["matchingLines"] = ordered.Where(l => l.State == LineStates.Committed).Select(LineView).ToList();
                summary["supersededLines"] = ordered.Where(l => l.State == LineStates.Voided).Select(LineView).ToList();
            }
            if (!detail) return (object)summary;
            summary["description"] = j.Description;
            summary["completion"] = j.CompletedOn is null ? null : new
            {
                completedOn = BusinessDate.Text(j.CompletedOn), completionNote = j.CompletionNote, completedUtc = j.CompletedUtc, completedBy = Actor(j.CompletedByProfileId),
                previouslyCompleted = j.WorkStatus != WorkStatuses.Completed,
            };
            summary["cancellation"] = j.IsCancelled ? new { reason = j.CancellationReason, by = Actor(j.CancelledByProfileId), utc = j.CancelledUtc } : null;
            summary["lines"] = jl.OrderBy(l => l.CommittedUtc).ThenBy(l => l.Id).Select(LineView).ToList();
            summary["progress"] = events.Where(e => e.JobId == j.Id).Select(e => new
            {
                id = e.Id, kind = e.Kind, fromStatus = e.FromStatus, toStatus = e.ToStatus, reason = e.Reason, businessDate = BusinessDate.Text(e.BusinessDate),
                percent = e.Percent, previousPercent = e.PreviousPercent, actor = Actor(e.ActorProfileId), occurredUtc = e.OccurredUtc,
            }).ToList();
            summary["corrections"] = corrections.Where(c => c.JobId == j.Id).Select(c => new
            {
                id = c.Id, number = c.Number, reason = c.Reason, actor = Actor(c.ActorProfileId), occurredUtc = c.OccurredUtc,
                items = System.Text.Json.JsonDocument.Parse(c.ItemsJson).RootElement.Clone(),
            }).ToList();
            summary["members"] = j.EquipmentTypeCode is { } code ? members.GetValueOrDefault(code) : null;
            summary["attachments"] = attachments.Select((a, i) => (a, i)).Where(x => x.a.JobId == j.Id).Select(x => attachmentViews[x.i]).ToList();
            return summary;
        }).ToList();
    }

    // ================================================================ target selector and position state (s4.4, s4.5)
    /// <summary>Job-target selector of one equipment: active instances of active, non-reserved definitions and their active positions (SRC02).</summary>
    public async Task<object> SelectableAsync(Guid equipmentId, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        var mains = await db.MainMechanismInstances.AsNoTracking().Where(m => m.EquipmentId == equipmentId && m.State == InstanceStates.Active).ToListAsync(ct);
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == equipmentId && s.State == InstanceStates.Active).ToListAsync(ct);
        var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == equipmentId && p.State == PositionStates.Active).OrderBy(p => p.SemanticKey).ToListAsync(ct);
        var mainDefs = await db.MainMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        bool SubOk(SubMechanismInstance s) => subDefs[s.SubDefinitionId] is { IsActive: true, IsReserved: false };
        return new
        {
            equipmentId, code = e.Code, lifecycle = e.Lifecycle,
            mains = mains.Where(m => mainDefs[m.MainDefinitionId].IsActive).OrderBy(m => mainDefs[m.MainDefinitionId].Code).Select(m => new
            {
                instanceId = m.Id, code = mainDefs[m.MainDefinitionId].Code, name = mainDefs[m.MainDefinitionId].Name,
                subs = subs.Where(s => s.MainInstanceId == m.Id && SubOk(s)).OrderBy(s => subDefs[s.SubDefinitionId].Code).Select(s => new
                {
                    instanceId = s.Id, code = subDefs[s.SubDefinitionId].Code, name = subDefs[s.SubDefinitionId].Name,
                    positions = positions.Where(p => p.SubInstanceId == s.Id).Select(p => new
                    {
                        id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, kind = p.PositionKind, uom = p.Uom, nominalQuantity = p.NominalQuantity,
                        isMajorSparePart = p.IsMajorSparePart,
                    }),
                }),
            }),
        };
    }

    /// <summary>Installation lots/items and events of one position, including voided events (HIS03, JOB10). Jobs-tab data (eq.jobs.view).</summary>
    public async Task<object> PositionInstallationsAsync(Guid equipmentId, Guid positionId, CancellationToken ct)
    {
        var p = await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound("Unknown position.");
        if (p.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        var installations = await db.Installations.AsNoTracking().Where(i => i.PartPositionId == positionId).ToListAsync(ct);
        var events = await db.InstallationEvents.AsNoTracking().Where(e => e.PartPositionId == positionId).OrderByDescending(e => e.Sequence).ToListAsync(ct);
        var lineIds = events.Where(e => e.ReplacementLineId != null).Select(e => e.ReplacementLineId!.Value).ToList();
        var lineJobs = await (from l in db.ReplacementLines join j in db.Jobs on l.JobId equals j.Id where lineIds.Contains(l.Id) select new { l.Id, JobId = j.Id, j.Number, l.Mode }).ToListAsync(ct);
        var byEvent = events.Where(e => e.ReplacementLineId != null && lineJobs.Any(x => x.Id == e.ReplacementLineId))
            .ToDictionary(e => e.Id, e => { var x = lineJobs.Single(y => y.Id == e.ReplacementLineId); return (Id: x.JobId, x.Number); });
        var seq = events.Where(e => e.InstalledInstallationId != null).ToDictionary(e => e.InstalledInstallationId!.Value, e => e.Sequence);
        var open = installations.Where(i => i.State == InstallationStates.Open).OrderByDescending(i => seq.GetValueOrDefault(i.Id)).ToList();
        // Repair-U2ac2 (D-532..D-534): the date floor of a new replacement, so a form can tell a back-dated line (before latestRecordedOn,
        // not before eventFloorOn) that needs a reason and a leader, and a date refused before the Commissioned on. The server rechecks.
        var floor = await engine.FloorAsync(p, ct);
        var commissionedOn = await engine.CommissionedOnAsync(equipmentId, ct);
        return new
        {
            dateFloor = new { latestRecordedOn = BusinessDate.Text(floor.On), eventFloorOn = BusinessDate.Text(floor.Hard), commissionedOn = BusinessDate.Text(commissionedOn) },
            equipmentId, position = new { id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, kind = p.PositionKind, uom = p.Uom, nominalQuantity = p.NominalQuantity, state = p.State, isMajorSparePart = p.IsMajorSparePart },
            current = open.Select(i => InstallationEngine.InstallationView(i, byEvent)),
            newestOpenInstallationId = open.FirstOrDefault()?.Id,
            knownInstalledQuantity = open.Sum(i => i.RemainingQuantity),
            latestEventDate = BusinessDate.Text(events.FirstOrDefault(e => e.VoidedUtc == null)?.BusinessDate),
            installations = installations.OrderByDescending(i => seq.GetValueOrDefault(i.Id)).Select(i => InstallationEngine.InstallationView(i, byEvent)),
            events = events.Select(e => new
            {
                id = e.Id, sequence = e.Sequence, kind = e.Kind, businessDate = BusinessDate.Text(e.BusinessDate), voided = e.VoidedUtc is not null, voidedUtc = e.VoidedUtc,
                voidedByCorrectionId = e.VoidedByCorrectionId, removedInstallationId = e.RemovedInstallationId, removedQuantity = e.RemovedQuantity,
                removedItemKnown = e.RemovedItemKnown, removedItemDescription = e.RemovedItemDescription, removedItemSerial = e.RemovedItemSerial,
                removedUnknown = e.RemovedInstallationId is null && !e.RemovedItemKnown && e.Kind != EventKinds.Baseline,
                installedInstallationId = e.InstalledInstallationId, recordedUtc = e.RecordedUtc,
                job = byEvent.TryGetValue(e.Id, out var j) ? new { id = j.Id, number = j.Number } : null,
                mode = lineJobs.FirstOrDefault(x => x.Id == e.ReplacementLineId)?.Mode,
            }),
            emptyState = events.Count == 0 ? "noWorkRecorded" : null,
        };
    }
}
