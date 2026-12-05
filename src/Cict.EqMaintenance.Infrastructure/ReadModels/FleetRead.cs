using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.ReadModels;

/// <summary>Current-only projections. Jobs history/events never pass through these responses.</summary>
public sealed class FleetRead(EqDbContext db, IClock clock, SparePartRegister spares, StatusWork status, DocumentRead documents)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    public async Task<object> FleetAsync(string? type, string? state, string? lifecycle, string? search, string? flag, CancellationToken ct)
    {
        if (state is not (null or "" or "readyForOps" or "isolated")) throw EqProblemException.Unprocessable("invalid_status", "Choose Ready for OPS or Isolated.");
        lifecycle = string.IsNullOrEmpty(lifecycle) ? "active" : lifecycle;
        if (lifecycle is not ("active" or "retired" or "all")) throw EqProblemException.Validation("lifecycle", "active, retired or all.");
        if (flag is not (null or "" or "overdue")) throw EqProblemException.Validation("flag", "overdue.");
        var types = await db.EquipmentTypes.AsNoTracking().OrderBy(t => t.SortOrder).ThenBy(t => t.Code).ToListAsync(ct);
        var q = db.Equipment.AsNoTracking().AsQueryable();
        if (!string.IsNullOrEmpty(type)) q = q.Where(e => db.EquipmentTypes.Any(t => t.Id == e.EquipmentTypeId && t.Code == type));
        if (!string.IsNullOrWhiteSpace(search)) { var term = search.Trim(); q = q.Where(e => e.Code.Contains(term) || (e.Name != null && e.Name.Contains(term))); }
        // No joins and no silent 500-record cap: one equipment contributes once to the population.
        var equipment = await q.OrderBy(e => e.NormalizedCode).ToListAsync(ct);
        var ids = equipment.Select(e => e.Id).ToList();
        // Repair-U2ab F3 (D-516): one SQL count with the Jobs list's rules instead of building every major spare part (12,318 rows).
        var overdue = await spares.OverdueCountsAsync(ids, ct);
        var changes = await db.OperationalStatusChanges.AsNoTracking().Where(c => ids.Contains(c.EquipmentId) && db.Equipment.Any(e => e.CurrentStatusChangeId == c.Id)).ToDictionaryAsync(c => c.EquipmentId, ct);
        var bindings = (await AvailableBindings().Where(b => ids.Contains(b.EquipmentId)).Select(b => b.EquipmentId).ToListAsync(ct)).ToHashSet();
        var work = await db.Jobs.AsNoTracking().Where(j => j.ShowOnDashboard && !j.IsCancelled && j.WorkStatus != WorkStatuses.Completed).Select(j => new { j.Id, j.EquipmentId, j.EquipmentTypeCode, j.WorkStatus }).ToListAsync(ct);
        var active = equipment.Where(e => e.Lifecycle == Lifecycles.Active).ToList();
        object Counts(IEnumerable<Equipment> items) { var a = items.ToList(); return new { all = a.Count, readyForOps = a.Count(e => e.CurrentStatus == OperationalStatuses.ReadyForOps), isolated = a.Count(e => e.CurrentStatus == OperationalStatuses.Isolated), sparePartsOverdue = a.Sum(e => overdue.GetValueOrDefault(e.Id)) }; }
        var ready = active.Count(e => e.CurrentStatus == OperationalStatuses.ReadyForOps);
        var now = clock.UtcNow;
        var shown = equipment.Where(e => lifecycle == "all" || e.Lifecycle == lifecycle).Where(e => string.IsNullOrEmpty(state) || e.CurrentStatus == state).Where(e => flag != "overdue" || overdue.GetValueOrDefault(e.Id) > 0).ToList();
        var refresh = await db.EqSettings.AsNoTracking().Where(s => s.Id == 1).Select(s => (int?)s.FleetRefreshSeconds).SingleOrDefaultAsync(ct) ?? 60;
        return new
        {
            generatedUtc = now, refreshSeconds = refresh,
            totals = new { all = active.Count, readyForOps = ready, isolated = active.Count - ready, readyPercent = active.Count == 0 ? (decimal?)null : Math.Round(100m * ready / active.Count, 1), sparePartsOverdue = active.Sum(e => overdue.GetValueOrDefault(e.Id)) },
            groups = types.Where(t => string.IsNullOrEmpty(type) || t.Code == type).Select(t => new
            {
                type = new { id = t.Id, code = t.Code, name = t.Name }, counts = Counts(active.Where(e => e.EquipmentTypeId == t.Id)),
                items = shown.Where(e => e.EquipmentTypeId == t.Id).Select(e => new
                {
                    id = e.Id, code = e.Code, name = e.Name, lifecycle = e.Lifecycle, dataOrigin = e.DataOrigin,
                    status = new { current = e.CurrentStatus, sinceUtc = e.CurrentStatusSinceUtc, currentChangeId = e.CurrentStatusChangeId, reason = StatusWork.DisplayReason(changes.GetValueOrDefault(e.Id)), durationSeconds = (long)Math.Max(0, (now - e.CurrentStatusSinceUtc).TotalSeconds) },
                    lastActivityUtc = e.LastActivityUtc, overdueParts = overdue.GetValueOrDefault(e.Id),
                    openJobs = new { pending = work.Count(j => (j.EquipmentId == e.Id || (e.Lifecycle == Lifecycles.Active && j.EquipmentTypeCode == t.Code)) && j.WorkStatus == WorkStatuses.Pending), current = work.Count(j => (j.EquipmentId == e.Id || (e.Lifecycle == Lifecycles.Active && j.EquipmentTypeCode == t.Code)) && j.WorkStatus == WorkStatuses.Current) },
                    has3dView = SceneEquipmentTypes.Supports(t.Code) && bindings.Contains(e.Id),
                }),
            }),
        };
    }

    private async Task<Equipment> EquipmentAsync(Guid id, CancellationToken ct) => await db.Equipment.AsNoTracking().SingleOrDefaultAsync(e => e.Id == id, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");

    private IQueryable<EquipmentSceneBinding> AvailableBindings() =>
        from b in db.EquipmentSceneBindings.AsNoTracking()
        join e in db.Equipment on b.EquipmentId equals e.Id
        join v in db.SceneModelVersions on b.SceneModelVersionId equals v.Id
        join s in db.SceneModels on v.SceneModelId equals s.Id
        join m in db.EquipmentModels on s.EquipmentModelId equals m.Id
        where b.Status == BindingStatuses.Active && e.ModelAssociationState == ModelAssociationStates.Verified
            && (v.Status == SceneVersionStatuses.Validated || v.Status == SceneVersionStatuses.Active)
            && e.EquipmentModelId == m.Id && e.EquipmentTypeId == m.EquipmentTypeId
        select b;

    private Task<string?> VerifiedModelCodeAsync(Equipment equipment, CancellationToken ct) =>
        equipment.ModelAssociationState == ModelAssociationStates.Verified
            ? db.EquipmentModels.Where(m => m.Id == equipment.EquipmentModelId).Select(m => (string?)m.Code).SingleOrDefaultAsync(ct)
            : Task.FromResult<string?>(null);

    public async Task<object> DetailAsync(Guid id, CancellationToken ct)
    {
        var e = await EquipmentAsync(id, ct);
        var t = await db.EquipmentTypes.AsNoTracking().SingleAsync(t => t.Id == e.EquipmentTypeId, ct);
        var supportsScene = SceneEquipmentTypes.Supports(t.Code);
        var b = supportsScene ? await AvailableBindings().SingleOrDefaultAsync(b => b.EquipmentId == id, ct) : null;
        var m = e.EquipmentModelId is { } mid && e.ModelAssociationState == ModelAssociationStates.Verified ? await db.EquipmentModels.AsNoTracking().SingleAsync(m => m.Id == mid, ct) : null;
        return new { id, code = e.Code, name = e.Name, type = t.Code, lifecycle = e.Lifecycle, dataOrigin = e.DataOrigin, status = await status.SummaryAsync(e, ct), lastActivityUtc = e.LastActivityUtc,
            model = m is null ? null : new { id = m.Id, code = m.Code, name = m.Name },
            scene = new { available = b is not null, bindingId = b?.Id, versionId = b?.SceneModelVersionId, reason = !supportsScene ? "Stage 1: 3D is unavailable for this equipment type." : b is null ? "No verified model binding. Equipment records remain available." : "Verified model binding active." } };
    }

    private async Task<(Equipment Equipment, List<PartPosition> Positions)> ScopeAsync(Guid id, string scope, Guid? target, CancellationToken ct)
    {
        var e = await EquipmentAsync(id, ct);
        if (!HistoryQuery.Scopes.Contains(scope)) throw EqProblemException.Validation("scope", "equipment, main, sub or part.");
        var q = db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id);
        if (scope != "equipment")
        {
            var valid = target is { } tid && (scope switch
            {
                "main" => await db.MainMechanismInstances.AnyAsync(m => m.Id == tid && m.EquipmentId == id, ct),
                "sub" => await db.SubMechanismInstances.AnyAsync(s => s.Id == tid && s.EquipmentId == id, ct),
                _ => await q.AnyAsync(p => p.Id == tid, ct),
            });
            if (!valid) throw EqProblemException.Unprocessable("target_not_in_equipment", "Select a component of this equipment.");
            q = scope switch { "main" => q.Where(p => p.MainInstanceId == target), "sub" => q.Where(p => p.SubInstanceId == target), _ => q.Where(p => p.Id == target) };
        }
        return (e, await q.OrderBy(p => p.SemanticKey).ToListAsync(ct));
    }

    private IQueryable<Job> ScopedJobs(Equipment e, string type, string scope, Guid? target, List<PartPosition> positions)
    {
        var ids = positions.Select(p => p.Id).ToList();
        var lines = db.ReplacementLines.Where(l => l.State == "committed" && ids.Contains(l.PartPositionId));
        var q = db.Jobs.AsNoTracking().Where(j => j.ShowOnDashboard && (j.EquipmentId == e.Id || (e.Lifecycle == Lifecycles.Active && j.EquipmentTypeCode == type) || lines.Any(l => l.JobId == j.Id)));
        return scope switch
        {
            "equipment" => q,
            "main" => q.Where(j => j.MainInstanceId == target || lines.Any(l => l.JobId == j.Id)),
            "sub" => q.Where(j => j.SubInstanceId == target || lines.Any(l => l.JobId == j.Id)),
            "group" => q.Where(j => (j.PartPositionId.HasValue && ids.Contains(j.PartPositionId.Value)) || lines.Any(l => l.JobId == j.Id)),
            _ => q.Where(j => j.PartPositionId == target || lines.Any(l => l.JobId == j.Id)),
        };
    }

    public async Task<object> HierarchyAsync(Guid id, bool inactive, CancellationToken ct)
    {
        var e = await EquipmentAsync(id, ct);
        var mains = await db.MainMechanismInstances.AsNoTracking().Where(m => m.EquipmentId == id).ToListAsync(ct);
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == id).ToListAsync(ct);
        var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id).ToListAsync(ct);
        var md = await db.MainMechanismDefinitions.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var sd = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var type = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        var jobs = await ScopedJobs(e, type, "equipment", null, positions).Where(j => !j.IsCancelled && j.WorkStatus != WorkStatuses.Completed).ToListAsync(ct);
        var jobIds = jobs.Select(j => j.Id).ToList();
        var lines = await db.ReplacementLines.AsNoTracking().Where(l => jobIds.Contains(l.JobId) && l.State == "committed").ToListAsync(ct);
        int Count(string scope, Guid target, IEnumerable<PartPosition> ps) { var pids = ps.Select(p => p.Id).ToHashSet(); return jobs.Count(j => (scope == "main" ? j.MainInstanceId == target : scope == "sub" ? j.SubInstanceId == target : j.PartPositionId == target) || lines.Any(l => l.JobId == j.Id && pids.Contains(l.PartPositionId))); }
        var binding = e.ModelAssociationState == ModelAssociationStates.Verified ? await db.EquipmentSceneBindings.AsNoTracking().SingleOrDefaultAsync(b => b.EquipmentId == id && b.Status == BindingStatuses.Active, ct) : null;
        var entries = binding is null ? [] : await db.SceneBindingEntries.AsNoTracking().Where(b => b.BindingId == binding.Id).ToListAsync(ct);
        var installations = await db.Installations.AsNoTracking().Where(i => i.EquipmentId == id && i.State == "open").ToListAsync(ct);
        var activeSubs = subs.Where(s => s.State == InstanceStates.Active && mains.Any(m => m.Id == s.MainInstanceId && m.State == InstanceStates.Active))
            .ToDictionary(s => s.Id, s => sd[s.SubDefinitionId].Code);
        var workbook = await ComponentTreeAsync(e, type, positions, activeSubs, ct);
        return new { equipmentId = id, workbook, mains = mains.Where(m => inactive || m.State == InstanceStates.Active).OrderBy(m => md[m.MainDefinitionId].Code).Select(m => new
        {
            instanceId = m.Id, code = md[m.MainDefinitionId].Code, name = md[m.MainDefinitionId].Name, state = m.State, definitionActive = md[m.MainDefinitionId].IsActive,
            openJobCount = Count("main", m.Id, positions.Where(p => p.MainInstanceId == m.Id)),
            subs = subs.Where(s => s.MainInstanceId == m.Id && (inactive || s.State == InstanceStates.Active)).OrderBy(s => sd[s.SubDefinitionId].Code).Select(s => new
            {
                instanceId = s.Id, code = sd[s.SubDefinitionId].Code, name = sd[s.SubDefinitionId].Name, state = s.State, definitionActive = sd[s.SubDefinitionId].IsActive,
                openJobCount = Count("sub", s.Id, positions.Where(p => p.SubInstanceId == s.Id)),
                positions = positions.Where(p => p.SubInstanceId == s.Id && (inactive || p.State == PositionStates.Active)).Select(p => new
                {
                    id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, kind = p.PositionKind, category = p.Category, uom = p.Uom, nominalQuantity = p.NominalQuantity, state = p.State,
                    openJobCount = Count("part", p.Id, [p]), nodeKey = entries.FirstOrDefault(b => b.PartPositionId == p.Id)?.NodeKey,
                    visual = entries.Any(b => b.PartPositionId == p.Id && b.NodeKey != null) ? "bound" : "unbound",
                    current = new { summary = string.Join(", ", installations.Where(i => i.PartPositionId == p.Id).Select(i => i.ItemDescription)), unknown = !installations.Any(i => i.PartPositionId == p.Id) },
                }),
            }),
        }) };
    }

    private async Task<(Equipment Equipment, List<PartPosition> Positions, QcWorkbook.Branch Group)> WorkbookScopeAsync(Guid id, string? groupId, CancellationToken ct)
    {
        var e = await EquipmentAsync(id, ct);
        var type = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        var mismatch = EqProblemException.Unprocessable("target_not_in_equipment", "Select a workbook group of this equipment.");
        if (groupId is null) throw mismatch;
        var activeSubs = await (from s in db.SubMechanismInstances
                                join m in db.MainMechanismInstances on s.MainInstanceId equals m.Id
                                join d in db.SubMechanismDefinitions on s.SubDefinitionId equals d.Id
                                where s.EquipmentId == id && s.State == InstanceStates.Active && m.State == InstanceStates.Active
                                select new { s.Id, d.Code }).ToDictionaryAsync(s => s.Id, s => s.Code, ct);
        var positions = await db.PartPositions.AsNoTracking()
            .Where(p => p.EquipmentId == id && p.State == PositionStates.Active).ToListAsync(ct);
        var tree = await ComponentTreeAsync(e, type, positions, activeSubs, ct);
        var group = QcWorkbook.Find(tree ?? [], groupId) ?? throw mismatch;
        var groupIds = group.Descendants().Select(p => p.PositionId).ToHashSet();
        return (e, positions.Where(p => groupIds.Contains(p.Id)).ToList(), group);
    }

    private async Task<QcWorkbook.Branch[]?> ComponentTreeAsync(Equipment equipment, string type, List<PartPosition> positions,
        Dictionary<Guid, string> activeSubs, CancellationToken ct)
    {
        var workbook = await PartWorkbookImporter.WorkbookEquipment(db).ContainsAsync(equipment.Id, ct);
        var groups = await new ComponentHierarchy(db, clock).GroupsAsync(equipment.EquipmentTypeId, workbook, false, ct);
        if (type == "QC" && groups.Count == 0)
            return QcWorkbook.Applies(type, await VerifiedModelCodeAsync(equipment, ct)) && activeSubs.Count > 0
                ? QcWorkbook.Build(positions.Where(p => p.State == PositionStates.Active && activeSubs.ContainsKey(p.SubInstanceId)).Select(p => (p, activeSubs[p.SubInstanceId]))) : null;
        return ComponentHierarchy.Tree(groups, positions.Where(p => p.ComponentSubAssemblyId is not null || activeSubs.ContainsKey(p.SubInstanceId))
            .Select(p => (p, activeSubs.GetValueOrDefault(p.SubInstanceId))), workbook);
    }

    public async Task<object> CurrentAsync(Guid id, string scope, Guid? target, string? groupId, string tab, bool jobsView, CancellationToken ct)
    {
        QcWorkbook.Branch? group = null;
        Equipment e;
        List<PartPosition> positions;
        if (scope == "group") (e, positions, group) = await WorkbookScopeAsync(id, groupId, ct);
        else (e, positions) = await ScopeAsync(id, scope, target, ct);
        var type = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        var retiredPart = scope == "part" && PartWorkbookImporter.Supports(type) && positions[0].State == PositionStates.Deactivated;
        if (retiredPart && (!jobsView || !await db.Jobs.AnyAsync(j => j.PartPositionId == target, ct)
            && !await db.ReplacementLines.AnyAsync(l => l.PartPositionId == target, ct)))
            throw EqProblemException.NotFound();
        object body;
        if (tab is "summary" or "spare-parts")
        {
            var rows = (await spares.RowsForPositionsAsync(positions.Where(p => retiredPart || p.State == PositionStates.Active).Select(p => p.Id).ToList(), ct))
                .Where(r => r.Available || retiredPart).ToList();
            if (tab == "spare-parts")
                body = new { rows = rows.Select(r => CurrentSpare(r.View, jobsView)), notMajorSparePart = scope == "part" && !positions[0].IsMajorSparePart };
            else
            {
                var open = await ScopedJobs(e, type, scope, target, positions).CountAsync(j => !j.IsCancelled && j.WorkStatus != WorkStatuses.Completed, ct);
                body = new { status = await status.SummaryAsync(e, ct), badges = new { specialOpen = open, sparePartsOverdue = rows.Count(r => r.Flag == "overdue"), sparePartsDueSoon = rows.Count(r => r.Flag == "dueSoon") } };
            }
        }
        else if (tab == "special")
        {
            var jobs = await ScopedJobs(e, type, scope, target, positions).ToListAsync(ct);
            var completed = jobs.Where(j => !j.IsCancelled && j.WorkStatus == WorkStatuses.Completed).OrderByDescending(j => j.CompletedOn).ThenByDescending(j => j.Number).ToList();
            var chosen = jobs.Where(j => !j.IsCancelled && j.WorkStatus != WorkStatuses.Completed).Concat(completed.Take(50));
            body = new
            {
                jobs = chosen.OrderByDescending(j => j.CompletedOn ?? BusinessDate.Of(j.CreatedUtc)).ThenByDescending(j => j.Number).Select(j => new
                {
                    id = j.Id, number = j.Number, equipment = new { id = e.Id, code = e.Code, type }, equipmentTypeCode = j.EquipmentTypeCode,
                    target = new { level = j.TargetLevel, mainInstanceId = j.MainInstanceId, subInstanceId = j.SubInstanceId, partPositionId = j.PartPositionId },
                    kind = j.Kind, title = j.Title, workStatus = j.WorkStatus, plannedOn = j.PlannedOn, completedOn = j.CompletedOn,
                    listedOn = j.CompletedOn ?? BusinessDate.Of(j.CreatedUtc),
                }),
                moreCompleted = completed.Count > 50,
                counts = new
                {
                    pending = jobs.Count(j => !j.IsCancelled && j.WorkStatus == "pending"),
                    current = jobs.Count(j => !j.IsCancelled && j.WorkStatus == "current"),
                    completed = completed.Count, cancelled = jobs.Count(j => j.IsCancelled),
                },
                openInJobs = jobsView ? new { equipment = id, scope = group is null ? scope : "equipment", target } : null,
            };
        }
        else if (tab == "technical")
        {
            var p = scope == "part" ? positions[0] : null;
            var model = e.ModelAssociationState == ModelAssociationStates.Verified ? e.EquipmentModelId : null;
            var defs = await db.ParameterDefinitions.AsNoTracking().OrderBy(d => d.SortOrder).ToListAsync(ct);
            var observations = model is null ? [] : await db.ParameterObservations.AsNoTracking().Include(o => o.Sources).Where(o => o.EquipmentModelId == model).ToListAsync(ct);
            var values = await db.ParameterValues.AsNoTracking().Where(v => v.IsCurrent && ((v.ScopeType == "equipment" && v.ScopeId == id) || (v.ScopeType == "equipmentModel" && v.ScopeId == model))).ToListAsync(ct);
            var subIds = positions.Select(p => p.SubInstanceId).Distinct().ToList();
            var selectedInstances = db.SubMechanismInstances.Where(s => s.EquipmentId == id);
            selectedInstances = scope switch
            {
                "main" => selectedInstances.Where(s => s.MainInstanceId == target && s.State == InstanceStates.Active),
                "sub" => selectedInstances.Where(s => s.Id == target),
                _ => selectedInstances.Where(s => subIds.Contains(s.Id))
            };
            var codes = scope == "equipment" ? [] : await selectedInstances.Join(db.SubMechanismDefinitions, s => s.SubDefinitionId, d => d.Id, (s, d) => d.Code).Distinct().ToListAsync(ct);
            var mains = codes.Select(c => c[..2]).ToHashSet();
            // U2-C75: a part lists only the specifications of its own mechanism (its sub or main code); the equipment-wide ones (no mechanism
            // code, e.g. rail gauge, outreach, SWL) stay with the equipment, main, sub and group reads.
            var parameters = defs.Where(d => (values.Any(v => v.ParameterCode == d.Code) || observations.Any(o => o.ParameterCode == d.Code)) && (scope == "equipment"
                || (d.MechanismCode == null ? scope != "part" : codes.Contains(d.MechanismCode) || mains.Contains(d.MechanismCode)))).Select(d =>
            {
                var val = values.FirstOrDefault(v => v.ParameterCode == d.Code && v.ScopeType == "equipment") ?? values.FirstOrDefault(v => v.ParameterCode == d.Code);
                var obs = observations.Where(o => o.ParameterCode == d.Code).ToList();
                var conflict = SourceConflictRule.IsConflict(obs); // D-380: equal value and unit agree with the same or a blank condition
                var chosen = !conflict ? SourceConflictRule.Representative(obs) : null;
                return new { code = d.Code, label = d.Label, value = val is not null ? (object?)val.NumericValue ?? val.TextValue : (object?)chosen?.NumericValue ?? chosen?.TextValue, unit = val?.Unit ?? chosen?.Unit ?? d.Unit, condition = val?.Condition ?? chosen?.Condition ?? d.Condition, verification = val?.Basis ?? (conflict ? "conflictingSources" : chosen?.Verification), sourceNote = val?.SourceNote, observations = obs.Select(o => new { value = (object?)o.NumericValue ?? o.TextValue, unit = o.Unit, condition = o.Condition, verification = o.Verification, drawingNumber = o.DrawingNumber, pdfPage = o.PdfPage }) };
            }).ToList();
            var current = p is null ? null : await db.Installations.AsNoTracking().Where(i => i.PartPositionId == p.Id && i.State == "open").Select(i => new { id = i.Id, itemDescription = i.ItemDescription, manufacturer = i.Manufacturer, modelOrPartNumber = i.ModelOrPartNumber, serialNumber = i.SerialNumber, quantity = i.RemainingQuantity, uom = i.Uom }).ToListAsync(ct);
            var condition = p?.ComponentSubAssemblyId is null ? null : await db.SparePartConditions.AsNoTracking()
                .Where(r => r.PartPositionId == p.Id).Select(r => new { r.Brand, r.SerialNumber }).SingleOrDefaultAsync(ct);
            var component = p?.ComponentSubAssemblyId is null ? null : new { specification = p.ComponentSpecification, quantity = p.ComponentQuantity,
                brand = condition?.Brand, serialNumber = condition?.SerialNumber, manualPage = p.ComponentManualPage };
            var componentPositions = group?.Descendants().Where(l => l.PositionId.HasValue)
                .Select(l => new { id = l.PositionId, l.Name, semanticKey = l.Key, l.WorkbookRow });
            body = new
            {
                identity = new { equipmentId = id, code = e.Code, scope, targetId = (object?)groupId ?? target, displayName = group?.Name ?? p?.DisplayName, semanticKey = p?.SemanticKey },
                attributes = scope == "equipment" ? new { commissionedOn = e.CommissionedOn, serialNumber = e.SerialNumber, manufacturer = e.Manufacturer } : null,
                currentInstallations = current,
                component,
                componentPositions,
                parameters,
                sourceReferences = await documents.EquipmentDocumentsAsync(id, p?.Id, ct),
                sceneUnavailableReason = !SceneEquipmentTypes.Supports(type) ? "3D unavailable in stage 1" : model is null ? "No verified model" : null,
            };
        }
        else throw EqProblemException.NotFound();
        var result = JsonSerializer.SerializeToElement(body, Json).EnumerateObject().ToDictionary(p => p.Name, p => (object?)p.Value.Clone());
        result["equipmentId"] = id;
        result["equipmentType"] = type;
        result["readOnly"] = retiredPart;
        result["scope"] = scope;
        result["targetId"] = (object?)groupId ?? target;
        result["tab"] = tab;
        return result;
    }

    // Explicitly exclude register actors/revisions/history metadata from the Fleet read model.
    private static object CurrentSpare(object view, bool jobsView)
    {
        var element = JsonSerializer.SerializeToElement(view, Json);
        string[] allowed = ["equipment", "position", "sparePartType", "condition", "brand", "modelOrPartNumber", "serialNumber", "itemDescription", "replacedOn", "fittedOn", "replacedPartial", "expectedLifeMonths", "expectedLifeSource", "nextPredictedReplacement", "predictionUnavailableReason", "flag", "remarks", "version", "updatedUtc", "shownInRightCard"];
        var result = element.EnumerateObject().Where(p => allowed.Contains(p.Name)).ToDictionary(p => p.Name, p => p.Value.Clone());
        if (jobsView)
        {
            var hasHistory = element.GetProperty("revision").GetInt32() > 0 &&
                (element.GetProperty("condition").ValueKind != JsonValueKind.Null || !PartWorkbookImporter.IsWorkbookSource(element.GetProperty("lastSource").GetString()));
            result["hasHistory"] = JsonSerializer.SerializeToElement(hasHistory);
        }
        return result;
    }
}
