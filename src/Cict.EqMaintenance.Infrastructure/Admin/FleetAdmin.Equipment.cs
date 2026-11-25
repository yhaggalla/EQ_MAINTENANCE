using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

public sealed partial class FleetAdmin
{
    // ================================================================ equipment views
    private async Task<Dictionary<Guid, string>> NamesAsync(IEnumerable<Guid?> ids, CancellationToken ct)
    {
        var list = ids.Where(i => i is not null).Select(i => i!.Value).Distinct().ToList();
        if (list.Count == 0) return [];
        return await db.UserProfiles.AsNoTracking().Where(p => list.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
    }

    private async Task<List<object>> EquipmentViewsAsync(List<Equipment> items, CancellationToken ct)
    {
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
        var models = await db.EquipmentModels.AsNoTracking().ToDictionaryAsync(m => m.Id, ct);
        var changeIds = items.Where(e => e.CurrentStatusChangeId is not null).Select(e => e.CurrentStatusChangeId!.Value).ToList();
        var changes = await db.OperationalStatusChanges.AsNoTracking().Where(c => changeIds.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        var names = await NamesAsync(changes.Values.Select(c => c.RecordedByProfileId), ct);
        var ids = items.Select(e => e.Id).ToList();
        var counts = await db.PartPositions.AsNoTracking().Where(p => ids.Contains(p.EquipmentId)).GroupBy(p => new { p.EquipmentId, p.State })
            .Select(g => new { g.Key.EquipmentId, g.Key.State, n = g.Count() }).ToListAsync(ct);
        // Repair-U2c F6 (U1 register "Open jobs"): open (pending or current, not cancelled) special jobs of the equipment plus the shared
        // type-wide jobs that apply to it while it is active, the same set that blocks retirement.
        var typeCodes = items.Select(e => types[e.EquipmentTypeId].Code).Distinct().ToList();
        var openWork = await db.Jobs.AsNoTracking().Where(j => j.WorkStatus != "completed" && !j.IsCancelled
                && ((j.EquipmentId != null && ids.Contains(j.EquipmentId.Value)) || (j.EquipmentTypeCode != null && typeCodes.Contains(j.EquipmentTypeCode))))
            .GroupBy(j => new { j.EquipmentId, j.EquipmentTypeCode }).Select(g => new { g.Key.EquipmentId, g.Key.EquipmentTypeCode, n = g.Count() }).ToListAsync(ct);
        return items.Select(e =>
        {
            var type = types[e.EquipmentTypeId];
            EquipmentModel? model = e.EquipmentModelId is { } mid ? models[mid] : null;
            OperationalStatusChange? change = e.CurrentStatusChangeId is { } cid ? changes.GetValueOrDefault(cid) : null;
            return (object)new
            {
                id = e.Id, code = e.Code, name = e.Name, type = new { id = type.Id, code = type.Code, name = type.Name },
                model = model is null ? null : new { id = model.Id, code = model.Code, name = model.Name, status = model.Status },
                modelAssociation = e.ModelAssociationState, modelAssociationNote = e.ModelAssociationNote, modelAssociatedUtc = e.ModelAssociatedUtc,
                lifecycle = e.Lifecycle, retiredUtc = e.RetiredUtc, retiredReason = e.RetiredReason,
                serialNumber = e.SerialNumber, manufacturer = e.Manufacturer, commissionedOn = e.CommissionedOn?.ToString("yyyy-MM-dd"),
                status = new
                {
                    current = e.CurrentStatus, sinceUtc = e.CurrentStatusSinceUtc, currentChangeId = e.CurrentStatusChangeId, reason = StatusWork.DisplayReason(change),
                    changedBy = change?.RecordedByProfileId is { } by ? new { profileId = by, displayName = names.GetValueOrDefault(by, "Unknown profile") } : null,
                    source = "manual",
                },
                positions = new
                {
                    draft = counts.Where(c => c.EquipmentId == e.Id && c.State == PositionStates.Draft).Sum(c => c.n),
                    active = counts.Where(c => c.EquipmentId == e.Id && c.State == PositionStates.Active).Sum(c => c.n),
                    deactivated = counts.Where(c => c.EquipmentId == e.Id && c.State == PositionStates.Deactivated).Sum(c => c.n),
                },
                openJobs = openWork.Where(w => w.EquipmentId == e.Id || (e.Lifecycle == Lifecycles.Active && w.EquipmentId == null && w.EquipmentTypeCode == type.Code)).Sum(w => w.n),
                dataOrigin = e.DataOrigin, lastActivityUtc = e.LastActivityUtc, createdUtc = e.CreatedUtc, version = Versions.Token(e.RowVersion),
            };
        }).ToList();
    }

    public async Task<object> ListEquipmentAsync(string? typeCode, string? lifecycle, string? q, CancellationToken ct)
    {
        var query = db.Equipment.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(typeCode))
        {
            var typeId = await db.EquipmentTypes.Where(t => t.Code == typeCode).Select(t => (Guid?)t.Id).SingleOrDefaultAsync(ct);
            query = query.Where(e => e.EquipmentTypeId == typeId);
        }
        if (lifecycle is "active" or "retired") query = query.Where(e => e.Lifecycle == lifecycle);
        if (!string.IsNullOrWhiteSpace(q)) { var n = q.Trim().ToUpperInvariant(); query = query.Where(e => e.NormalizedCode.Contains(n) || (e.Name != null && e.Name.Contains(q.Trim()))); }
        var items = await query.OrderBy(e => e.EquipmentTypeId).ThenBy(e => e.NormalizedCode).Take(500).ToListAsync(ct);
        return new { items = await EquipmentViewsAsync(items, ct), total = items.Count };
    }

    public async Task<object> GetEquipmentAsync(Guid id, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        return (await EquipmentViewsAsync([e], ct))[0];
    }

    private async Task<Equipment> LoadEquipmentAsync(Guid id, CancellationToken ct) =>
        await db.Equipment.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();

    private static object Brief(Equipment e) => new { id = e.Id, code = e.Code, lifecycle = e.Lifecycle, version = Versions.Token(e.RowVersion) };

    // ================================================================ equipment commands (ADM01, ADM04, SRC06, E1-E5)
    /// <summary>
    /// Registers equipment with an explicit initial Ready for OPS or Isolated chosen by Admin. The equipment row, its first
    /// status event and the audit rows commit together; there is no default, inferred or Unreported value (S03, E1, AM05).
    /// No model, serial, manufacturer or commissioning date is inferred; the model starts unassigned (SRC06).
    /// </summary>
    public async Task<CommandOutcome> CreateEquipmentAsync(ActorContext actor, CreateEquipment body, CancellationToken ct, string origin = DataOrigins.Admin)
    {
        var errors = new FieldErrors();
        var code = body.Code?.Trim() ?? "";
        if (!Rules.IsBusinessCode(code)) errors.Add("code", "Letters, digits, '-' or '_', at most 32 characters.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne); if (ne is not null) errors.Add("name", ne);
        var serial = Rules.CleanText(body.SerialNumber, 100, out var se); if (se is not null) errors.Add("serialNumber", se);
        var manufacturer = Rules.CleanText(body.Manufacturer, Rules.NameMax, out var me); if (me is not null) errors.Add("manufacturer", me);
        DateOnly? commissioned = null;
        try { commissioned = ParseDate(body.CommissionedOn, "commissionedOn"); } catch (EqProblemException) { errors.Add("commissionedOn", "Use YYYY-MM-DD."); }
        if (commissioned is { } c && c > BusinessToday) errors.Add("commissionedOn", "The commissioning date cannot be in the future.");
        if (body.EquipmentTypeId is null) errors.Add("equipmentTypeId", "The equipment type is required.");
        errors.ThrowIfAny();
        if (!OperationalStatuses.IsValid(body.InitialStatus))
            throw EqProblemException.Unprocessable("invalid_status", "Choose the initial status explicitly: Ready for OPS or Isolated.");
        var statusReason = Rules.CleanText(body.InitialStatusReason, Rules.ReasonMax, out var re);
        if (re is not null) throw EqProblemException.Validation("initialStatusReason", re);
        if (body.InitialStatus == OperationalStatuses.Isolated && statusReason is null)
            throw EqProblemException.Unprocessable("reason_required", "A reason is required for Isolated.");
        var type = await db.EquipmentTypes.SingleOrDefaultAsync(t => t.Id == body.EquipmentTypeId, ct) ?? throw EqProblemException.Validation("equipmentTypeId", "Unknown equipment type.");
        if (!type.IsActive) throw EqProblemException.Validation("equipmentTypeId", "The equipment type is inactive.");
        var normalized = Rules.NormalizeEquipmentCode(code);
        if (await db.Equipment.AnyAsync(e => e.NormalizedCode == normalized, ct)) throw EqProblemException.Conflict("duplicate_code", $"Equipment code {code} is already in use.");

        var now = clock.UtcNow;
        var e = new Equipment
        {
            Id = Guid.CreateVersion7(), Code = code, NormalizedCode = normalized, Name = name, EquipmentTypeId = type.Id, ModelAssociationState = ModelAssociationStates.Unassigned,
            Lifecycle = Lifecycles.Active, SerialNumber = serial, Manufacturer = manufacturer, CommissionedOn = commissioned,
            CurrentStatus = body.InitialStatus!, CurrentStatusSinceUtc = now, LastActivityUtc = now, DataOrigin = origin, CreatedByProfileId = actor.By(), CreatedUtc = now,
        };
        db.Equipment.Add(e);
        await db.SaveChangesAsync(ct);
        var change = new OperationalStatusChange
        {
            Id = Guid.CreateVersion7(), EquipmentId = e.Id, Sequence = 1, Status = e.CurrentStatus, Reason = statusReason, Kind = "initialization",
            EffectiveUtc = now, RecordedByProfileId = actor.By(),
        };
        db.OperationalStatusChanges.Add(change);
        await db.SaveChangesAsync(ct);
        e.CurrentStatusChangeId = change.Id;
        AuditLog.Add(db, actor, now, "equipment.create", "Equipment", e.Id.ToString(), e.Id,
            after: new { e.Code, e.Name, type = type.Code, e.SerialNumber, e.Manufacturer, commissionedOn = e.CommissionedOn, dataOrigin = origin });
        AuditLog.Add(db, actor, now, "status.initialize", "OperationalStatusChange", change.Id.ToString(), e.Id, reason: statusReason, after: new { status = change.Status, kind = change.Kind });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, (await EquipmentViewsAsync([e], ct))[0]);
    }

    public async Task<CommandOutcome> EditEquipmentAsync(ActorContext actor, Guid id, EditEquipment body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        Versions.Check(db, e, body.Version, x => x.RowVersion, () => Brief(e));
        var errors = new FieldErrors();
        var code = body.Code?.Trim() ?? "";
        if (!Rules.IsBusinessCode(code)) errors.Add("code", "Letters, digits, '-' or '_', at most 32 characters.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne); if (ne is not null) errors.Add("name", ne);
        var serial = Rules.CleanText(body.SerialNumber, 100, out var se); if (se is not null) errors.Add("serialNumber", se);
        var manufacturer = Rules.CleanText(body.Manufacturer, Rules.NameMax, out var me); if (me is not null) errors.Add("manufacturer", me);
        DateOnly? commissioned = null;
        try { commissioned = ParseDate(body.CommissionedOn, "commissionedOn"); } catch (EqProblemException) { errors.Add("commissionedOn", "Use YYYY-MM-DD."); }
        if (commissioned is { } c && c > BusinessToday) errors.Add("commissionedOn", "The commissioning date cannot be in the future.");
        errors.ThrowIfAny();
        var normalized = Rules.NormalizeEquipmentCode(code);
        if (normalized != e.NormalizedCode && await db.Equipment.AnyAsync(x => x.NormalizedCode == normalized && x.Id != id, ct))
            throw EqProblemException.Conflict("duplicate_code", $"Equipment code {code} is already in use.");
        var before = new { e.Code, e.Name, e.SerialNumber, e.Manufacturer, commissionedOn = e.CommissionedOn };
        e.Code = code; e.NormalizedCode = normalized; e.Name = name; e.SerialNumber = serial; e.Manufacturer = manufacturer; e.CommissionedOn = commissioned;
        AuditLog.Add(db, actor, clock.UtcNow, "equipment.edit", "Equipment", e.Id.ToString(), e.Id, before: before, after: new { e.Code, e.Name, e.SerialNumber, e.Manufacturer, commissionedOn = e.CommissionedOn });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, (await EquipmentViewsAsync([e], ct))[0]);
    }

    public async Task<CommandOutcome> RetireEquipmentAsync(ActorContext actor, Guid id, VersionReason body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        Versions.Check(db, e, body.Version, x => x.RowVersion, () => Brief(e));
        var reason = Reason(body.Reason);
        if (e.Lifecycle == Lifecycles.Retired) throw EqProblemException.Conflict("equipment_retired", "The equipment is already retired.");
        var typeCode = await db.EquipmentTypes.Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        var open = await db.Jobs.Where(j => (j.EquipmentId == id || j.EquipmentTypeCode == typeCode) && j.WorkStatus != "completed" && !j.IsCancelled)
            .Select(j => new { j.Id, j.Number }).Take(20).ToListAsync(ct);
        if (open.Count > 0)
            throw new EqProblemException(409, "open_jobs_exist", "Complete or cancel the open special jobs (including shared type-wide jobs) before retiring.") { Extensions = new Dictionary<string, object?> { ["jobs"] = open } };
        var now = clock.UtcNow;
        e.Lifecycle = Lifecycles.Retired; e.RetiredUtc = now; e.RetiredByProfileId = actor.By(); e.RetiredReason = reason; e.LastActivityUtc = now;
        AuditLog.Add(db, actor, now, "equipment.retire", "Equipment", e.Id.ToString(), e.Id, reason: reason, before: new { lifecycle = Lifecycles.Active }, after: new { lifecycle = Lifecycles.Retired });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, (await EquipmentViewsAsync([e], ct))[0]);
    }

    /// <summary>Reactivation needs an explicit status choice, recorded as a manual status event in the same transaction (E1, E3).</summary>
    public async Task<CommandOutcome> ReactivateEquipmentAsync(ActorContext actor, Guid id, ReactivateEquipment body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        Versions.Check(db, e, body.Version, x => x.RowVersion, () => Brief(e));
        var reason = Reason(body.Reason);
        if (e.Lifecycle == Lifecycles.Active) throw EqProblemException.Conflict("equipment_active", "The equipment is already active.");
        if (!OperationalStatuses.IsValid(body.Status)) throw EqProblemException.Unprocessable("invalid_status", "Choose the status explicitly: Ready for OPS or Isolated.");
        var statusReason = Rules.CleanText(body.StatusReason, Rules.ReasonMax, out var statusReasonError);
        if (statusReasonError is not null) throw EqProblemException.Validation("statusReason", statusReasonError);
        if (body.Status == OperationalStatuses.Isolated && statusReason is null) throw EqProblemException.Unprocessable("reason_required", "A reason is required for Isolated.");
        var now = clock.UtcNow;
        var last = await db.OperationalStatusChanges.Where(c => c.EquipmentId == id).OrderByDescending(c => c.Sequence).FirstAsync(ct);
        var change = new OperationalStatusChange
        {
            Id = Guid.CreateVersion7(), EquipmentId = id, Sequence = last.Sequence + 1, Status = body.Status!, PreviousStatus = e.CurrentStatus, PreviousChangeId = last.Id,
            Reason = statusReason ?? reason, Kind = "change", EffectiveUtc = now, RecordedByProfileId = actor.By(),
        };
        db.OperationalStatusChanges.Add(change);
        await db.SaveChangesAsync(ct);
        e.Lifecycle = Lifecycles.Active; e.RetiredUtc = null; e.RetiredByProfileId = null; e.RetiredReason = null;
        e.CurrentStatus = change.Status; e.CurrentStatusChangeId = change.Id; e.CurrentStatusSinceUtc = now; e.LastActivityUtc = now;
        AuditLog.Add(db, actor, now, "equipment.reactivate", "Equipment", e.Id.ToString(), e.Id, reason: reason, before: new { lifecycle = Lifecycles.Retired }, after: new { lifecycle = Lifecycles.Active });
        AuditLog.Add(db, actor, now, "status.change", "OperationalStatusChange", change.Id.ToString(), e.Id, reason: change.Reason, before: new { status = change.PreviousStatus }, after: new { status = change.Status });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, (await EquipmentViewsAsync([e], ct))[0]);
    }

    /// <summary>Explicit Admin association with an active (reviewed) model of the same type, or removal (SRC06, E4). Never moves positions.</summary>
    public async Task<CommandOutcome> SetModelAssociationAsync(ActorContext actor, Guid id, ModelAssociation body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        Versions.Check(db, e, body.Version, x => x.RowVersion, () => Brief(e));
        var note = Rules.CleanText(body.Note, Rules.ReasonMax, out var ne);
        if (ne is not null) throw EqProblemException.Validation("note", ne);
        if (note is null) throw EqProblemException.Validation("note", "A note explaining the association is required.");
        var before = new { model = e.EquipmentModelId, state = e.ModelAssociationState };
        if (body.EquipmentModelId is { } modelId)
        {
            var model = await db.EquipmentModels.SingleOrDefaultAsync(m => m.Id == modelId, ct) ?? throw EqProblemException.Validation("equipmentModelId", "Unknown model.");
            if (model.EquipmentTypeId != e.EquipmentTypeId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The model belongs to another equipment type.");
            if (model.Status != ModelStatuses.Active) throw EqProblemException.Unprocessable("model_not_active", "Only an active (reviewed and validated) model can be associated.");
            e.EquipmentModelId = model.Id; e.ModelAssociationState = ModelAssociationStates.Verified;
        }
        else
        {
            e.EquipmentModelId = null; e.ModelAssociationState = ModelAssociationStates.Unassigned;
        }
        e.ModelAssociationNote = note; e.ModelAssociatedByProfileId = actor.By(); e.ModelAssociatedUtc = clock.UtcNow;
        AuditLog.Add(db, actor, clock.UtcNow, "equipment.modelAssociation", "Equipment", e.Id.ToString(), e.Id, reason: note, before: before,
            after: new { model = e.EquipmentModelId, state = e.ModelAssociationState });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, (await EquipmentViewsAsync([e], ct))[0]);
    }

    // ================================================================ structure (instances and positions)
    public async Task<object> StructureAsync(Guid id, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        var mains = await db.MainMechanismInstances.AsNoTracking().Where(m => m.EquipmentId == id).ToListAsync(ct);
        var subs = await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == id).ToListAsync(ct);
        var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id).OrderBy(p => p.SemanticKey).ToListAsync(ct);
        var mainDefs = await db.MainMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(d => d.Id, ct);
        var referenced = await ReferencedPositionIdsAsync(id, ct);
        var withHistory = (await db.InstallationEvents.AsNoTracking().Where(x => x.EquipmentId == id).Select(x => x.PartPositionId).Distinct().ToListAsync(ct)).ToHashSet();
        int? templateRevision = e.EquipmentModelId is { } mid ? await db.EquipmentModels.Where(m => m.Id == mid).Select(m => (int?)m.TemplateRevision).SingleAsync(ct) : null;
        return new
        {
            equipmentId = id, code = e.Code, templateRevision, modelAssociation = e.ModelAssociationState,
            mains = mains.OrderBy(m => mainDefs[m.MainDefinitionId].Code).Select(m => new
            {
                instanceId = m.Id, code = mainDefs[m.MainDefinitionId].Code, name = mainDefs[m.MainDefinitionId].Name, state = m.State, definitionActive = mainDefs[m.MainDefinitionId].IsActive,
                subs = subs.Where(s => s.MainInstanceId == m.Id).OrderBy(s => subDefs[s.SubDefinitionId].Code).Select(s => new
                {
                    instanceId = s.Id, subDefinitionId = s.SubDefinitionId, code = subDefs[s.SubDefinitionId].Code, name = subDefs[s.SubDefinitionId].Name, state = s.State,
                    definitionActive = subDefs[s.SubDefinitionId].IsActive, reserved = subDefs[s.SubDefinitionId].IsReserved, instantiatedFromTemplateRevision = s.InstantiatedFromTemplateRevision,
                    positions = positions.Where(p => p.SubInstanceId == s.Id).Select(p => PositionView(p, referenced.Contains(p.Id), withHistory.Contains(p.Id))),
                }),
            }),
        };
    }

    private static object PositionView(PartPosition p, bool referenced, bool history) => new
    {
        id = p.Id, semanticKey = p.SemanticKey, displayName = p.DisplayName, kind = p.PositionKind, category = p.Category, uom = p.Uom, nominalQuantity = p.NominalQuantity,
        state = p.State, positionTemplateId = p.PositionTemplateId, sources = JsonDocument.Parse(p.SourceReferencesJson).RootElement.Clone(),
        isMajorSparePart = p.IsMajorSparePart, sparePartTypeId = p.SparePartTypeId, expectedLifeMonthsOverride = p.ExpectedLifeMonthsOverride,
        referenced, hasHistory = history, keyFrozen = p.State != PositionStates.Draft, version = Versions.Token(p.RowVersion),
    };

    /// <summary>Positions referenced by work, history, register or binding rows (no delete, no re-key, no re-parent).</summary>
    private async Task<HashSet<Guid>> ReferencedPositionIdsAsync(Guid equipmentId, CancellationToken ct)
    {
        var ids = new HashSet<Guid>();
        ids.UnionWith(await db.InstallationEvents.Where(x => x.EquipmentId == equipmentId).Select(x => x.PartPositionId).ToListAsync(ct));
        ids.UnionWith(await db.ReplacementLines.Where(x => x.EquipmentId == equipmentId).Select(x => x.PartPositionId).ToListAsync(ct));
        ids.UnionWith(await db.Jobs.Where(x => x.EquipmentId == equipmentId && x.PartPositionId != null).Select(x => x.PartPositionId!.Value).ToListAsync(ct));
        ids.UnionWith(await db.SparePartConditions.Where(x => x.EquipmentId == equipmentId).Select(x => x.PartPositionId).ToListAsync(ct));
        ids.UnionWith(await db.SceneBindingEntries.Where(x => x.EquipmentId == equipmentId && x.PartPositionId != null).Select(x => x.PartPositionId!.Value).ToListAsync(ct));
        return ids;
    }

    // ================================================================ instantiation (ADM02, P2, P4)
    private sealed record Plan(List<(MainMechanismDefinition Main, bool Exists)> Mains, List<(SubMechanismDefinition Sub, string Applicability, bool Exists)> Subs,
        List<(Domain.Fleet.PositionTemplate Template, SubMechanismDefinition Sub)> Positions, List<SubMechanismDefinition> UnknownSubs, int TemplateRevision, Guid ModelId);

    private async Task<Plan> PlanAsync(Equipment e, IReadOnlyCollection<Guid> includeUnknown, CancellationToken ct)
    {
        if (e.ModelAssociationState != ModelAssociationStates.Verified || e.EquipmentModelId is not { } modelId)
            throw EqProblemException.Unprocessable("model_not_verified", "Associate a verified model before instantiating its template.");
        var model = await db.EquipmentModels.AsNoTracking().SingleAsync(m => m.Id == modelId, ct);
        var subDefs = await db.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).ToDictionaryAsync(s => s.Id, ct);
        var app = await db.ModelApplicabilities.AsNoTracking().Where(a => a.EquipmentModelId == modelId).ToDictionaryAsync(a => a.SubDefinitionId, a => a.State, ct);
        bool Usable(SubMechanismDefinition s) => s.IsActive && !s.IsReserved && s.Main!.IsActive;
        var applicable = subDefs.Values.Where(s => Usable(s) && app.GetValueOrDefault(s.Id) == ApplicabilityStates.Applicable).ToList();
        var unknown = subDefs.Values.Where(s => Usable(s) && app.GetValueOrDefault(s.Id, ApplicabilityStates.Unknown) == ApplicabilityStates.Unknown).OrderBy(s => s.Code).ToList();
        foreach (var idIncluded in includeUnknown)
            if (!unknown.Any(s => s.Id == idIncluded)) throw EqProblemException.Validation("includeUnknownSubDefinitionIds", "Only active sub mechanisms of unknown applicability can be included.");
        var chosen = applicable.Concat(unknown.Where(s => includeUnknown.Contains(s.Id))).ToList();
        var existingSubs = (await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == e.Id).Select(s => s.SubDefinitionId).ToListAsync(ct)).ToHashSet();
        var existingMains = (await db.MainMechanismInstances.AsNoTracking().Where(m => m.EquipmentId == e.Id).Select(m => m.MainDefinitionId).ToListAsync(ct)).ToHashSet();
        var existingKeys = (await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == e.Id).Select(p => p.SemanticKey).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        var templates = await db.PositionTemplates.AsNoTracking().Where(t => t.EquipmentModelId == modelId && t.Status == TemplateStatuses.Confirmed).OrderBy(t => t.SortOrder).ToListAsync(ct);
        var chosenIds = applicable.Select(s => s.Id).ToHashSet(); // positions only for applicable subs (T2)
        var positions = templates.Where(t => chosenIds.Contains(t.SubDefinitionId) && !existingKeys.Contains(t.SemanticKey)).Select(t => (t, subDefs[t.SubDefinitionId])).ToList();
        var mains = chosen.Select(s => s.Main!).DistinctBy(m => m.Id).OrderBy(m => m.Code).Select(m => (m, existingMains.Contains(m.Id))).ToList();
        var subs = chosen.OrderBy(s => s.Code).Select(s => (s, app.GetValueOrDefault(s.Id, ApplicabilityStates.Unknown), existingSubs.Contains(s.Id))).ToList();
        return new Plan(mains, subs, positions, unknown.Where(s => !existingSubs.Contains(s.Id) && !includeUnknown.Contains(s.Id)).ToList(), model.TemplateRevision, modelId);
    }

    public async Task<object> PreviewInstantiationAsync(Guid id, Instantiation body, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        var plan = await PlanAsync(e, body.IncludeUnknownSubDefinitionIds ?? [], ct);
        return PlanView(plan);
    }

    private static object PlanView(Plan plan) => new
    {
        templateRevision = plan.TemplateRevision,
        additions = new
        {
            mainInstances = plan.Mains.Where(m => !m.Exists).Select(m => new { code = m.Main.Code, name = m.Main.Name }),
            subInstances = plan.Subs.Where(s => !s.Exists).Select(s => new { code = s.Sub.Code, name = s.Sub.Name, applicability = s.Applicability }),
            positions = plan.Positions.Select(p => new { templateId = p.Template.Id, semanticKey = p.Template.SemanticKey, displayName = p.Template.DisplayName, subCode = p.Sub.Code, kind = p.Template.PositionKind }),
        },
        unchangedExisting = new { mainInstances = plan.Mains.Count(m => m.Exists), subInstances = plan.Subs.Count(s => s.Exists) },
        unknownApplicabilityNeedingDecision = plan.UnknownSubs.Select(s => new { subDefinitionId = s.Id, code = s.Code, name = s.Name }),
        note = "Instantiation adds draft positions only; existing instances, positions and history are never changed, renamed or removed.",
    };

    public async Task<CommandOutcome> InstantiateAsync(ActorContext actor, Guid id, Instantiation body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment cannot be instantiated.");
        var plan = await PlanAsync(e, body.IncludeUnknownSubDefinitionIds ?? [], ct);
        if (body.TemplateRevision != plan.TemplateRevision)
            throw EqProblemException.Conflict("version_conflict", "The model template changed since the preview; preview again.", PlanView(plan));
        var now = clock.UtcNow;
        var mainInstances = await db.MainMechanismInstances.Where(m => m.EquipmentId == id).ToDictionaryAsync(m => m.MainDefinitionId, ct);
        foreach (var (main, exists) in plan.Mains.Where(m => !m.Exists))
        {
            var mi = new MainMechanismInstance { Id = Guid.CreateVersion7(), EquipmentId = id, MainDefinitionId = main.Id, State = InstanceStates.Active, CreatedUtc = now, CreatedByProfileId = actor.By() };
            db.MainMechanismInstances.Add(mi);
            mainInstances[main.Id] = mi;
        }
        var subInstances = await db.SubMechanismInstances.Where(s => s.EquipmentId == id).ToDictionaryAsync(s => s.SubDefinitionId, ct);
        foreach (var (sub, _, exists) in plan.Subs.Where(s => !s.Exists))
        {
            var si = new SubMechanismInstance
            {
                Id = Guid.CreateVersion7(), EquipmentId = id, MainInstanceId = mainInstances[sub.MainDefinitionId].Id, MainDefinitionId = sub.MainDefinitionId,
                SubDefinitionId = sub.Id, State = InstanceStates.Active, InstantiatedFromTemplateRevision = plan.TemplateRevision, CreatedUtc = now, CreatedByProfileId = actor.By(),
            };
            db.SubMechanismInstances.Add(si);
            subInstances[sub.Id] = si;
        }
        await db.SaveChangesAsync(ct);
        foreach (var (t, sub) in plan.Positions)
        {
            var si = subInstances[sub.Id];
            db.PartPositions.Add(new PartPosition
            {
                Id = Guid.CreateVersion7(), EquipmentId = id, MainInstanceId = si.MainInstanceId, SubInstanceId = si.Id, SemanticKey = t.SemanticKey, DisplayName = t.DisplayName,
                PositionKind = t.PositionKind, Category = t.Category, Uom = t.DefaultUom, NominalQuantity = t.NominalQuantity, PositionTemplateId = t.Id,
                State = PositionStates.Draft, SourceReferencesJson = t.SourceReferencesJson, IsMajorSparePart = t.SparePartTypeId is not null, SparePartTypeId = t.SparePartTypeId,
                CreatedUtc = now, CreatedByProfileId = actor.By(),
            });
        }
        e.LastActivityUtc = now;
        var summary = new
        {
            templateRevision = plan.TemplateRevision, mainInstances = plan.Mains.Count(m => !m.Exists), subInstances = plan.Subs.Count(s => !s.Exists), positions = plan.Positions.Count,
        };
        AuditLog.Add(db, actor, now, "equipment.instantiate", "Equipment", e.Id.ToString(), e.Id, after: summary);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, summary);
    }

    public async Task<CommandOutcome> ConfirmPositionsAsync(ActorContext actor, Guid id, ConfirmPositions body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        var ids = body.PositionIds ?? throw EqProblemException.Validation("positionIds", "Choose the positions to confirm.");
        var positions = await db.PartPositions.Where(p => ids.Contains(p.Id)).ToListAsync(ct);
        if (positions.Count != ids.Distinct().Count() || positions.Any(p => p.EquipmentId != id))
            throw EqProblemException.Unprocessable("target_not_in_equipment", "A position does not belong to this equipment.");
        var now = clock.UtcNow;
        var confirmed = 0;
        foreach (var p in positions.Where(p => p.State == PositionStates.Draft))
        {
            p.State = PositionStates.Active; p.ConfirmedByProfileId = actor.By(); p.ConfirmedUtc = now; confirmed++;
        }
        if (confirmed > 0)
        {
            e.LastActivityUtc = now;
            AuditLog.Add(db, actor, now, "position.confirm", "Equipment", e.Id.ToString(), e.Id, after: new { confirmed });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, new { confirmed });
    }

    // ================================================================ equipment-specific instances (S10)
    public async Task<CommandOutcome> AddMechanismInstanceAsync(ActorContext actor, Guid id, AddMechanismInstance body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no structural additions.");
        var sub = await db.SubMechanismDefinitions.Include(s => s.Main).SingleOrDefaultAsync(s => s.Id == body.SubDefinitionId, ct)
            ?? throw EqProblemException.Validation("subDefinitionId", "Unknown sub mechanism.");
        if (sub.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", "A reserved definition cannot be added to equipment.");
        if (!sub.IsActive || !sub.Main!.IsActive) throw EqProblemException.Unprocessable("definition_inactive", "The sub mechanism is inactive.");
        if (await db.SubMechanismInstances.AnyAsync(s => s.EquipmentId == id && s.SubDefinitionId == sub.Id, ct))
            throw EqProblemException.Conflict("duplicate_code", $"{sub.Code} already exists on this equipment.");
        var now = clock.UtcNow;
        var main = await db.MainMechanismInstances.SingleOrDefaultAsync(m => m.EquipmentId == id && m.MainDefinitionId == sub.MainDefinitionId, ct);
        if (main is null)
        {
            main = new MainMechanismInstance { Id = Guid.CreateVersion7(), EquipmentId = id, MainDefinitionId = sub.MainDefinitionId, State = InstanceStates.Active, CreatedUtc = now, CreatedByProfileId = actor.By() };
            db.MainMechanismInstances.Add(main);
            await db.SaveChangesAsync(ct);
        }
        var si = new SubMechanismInstance { Id = Guid.CreateVersion7(), EquipmentId = id, MainInstanceId = main.Id, MainDefinitionId = sub.MainDefinitionId, SubDefinitionId = sub.Id, State = InstanceStates.Active, CreatedUtc = now, CreatedByProfileId = actor.By() };
        db.SubMechanismInstances.Add(si);
        e.LastActivityUtc = now;
        AuditLog.Add(db, actor, now, "instance.add", "SubMechanismInstance", si.Id.ToString(), id, reason: Rules.CleanText(body.Reason, Rules.ReasonMax, out _), after: new { sub = sub.Code });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, new { instanceId = si.Id, mainInstanceId = main.Id, code = sub.Code });
    }

    public async Task<CommandOutcome> SetInstanceStateAsync(ActorContext actor, Guid id, Guid instanceId, bool active, InstanceStateChange body, CancellationToken ct)
    {
        var reason = Reason(body.Reason);
        var now = clock.UtcNow;
        var sub = await db.SubMechanismInstances.SingleOrDefaultAsync(s => s.Id == instanceId, ct);
        if (sub is not null)
        {
            if (sub.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The instance belongs to another equipment item.");
            if (!active && await db.PartPositions.AnyAsync(p => p.SubInstanceId == instanceId && p.State == PositionStates.Active, ct))
                throw EqProblemException.Conflict("positions_active", "Deactivate the active positions below this sub mechanism first.");
            if (active && await db.MainMechanismInstances.AnyAsync(m => m.Id == sub.MainInstanceId && m.State != InstanceStates.Active, ct))
                throw EqProblemException.Conflict("parent_inactive", "Activate the main mechanism instance first.");
            var target = active ? InstanceStates.Active : InstanceStates.Deactivated;
            if (sub.State != target)
            {
                AuditLog.Add(db, actor, now, active ? "instance.activate" : "instance.deactivate", "SubMechanismInstance", sub.Id.ToString(), id, reason: reason, before: new { state = sub.State }, after: new { state = target });
                sub.State = target;
                await db.SaveChangesAsync(ct);
            }
            return new CommandOutcome(200, new { instanceId, level = "sub", state = sub.State });
        }
        var main = await db.MainMechanismInstances.SingleOrDefaultAsync(m => m.Id == instanceId, ct) ?? throw EqProblemException.NotFound();
        if (main.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The instance belongs to another equipment item.");
        if (!active && await db.SubMechanismInstances.AnyAsync(s => s.MainInstanceId == instanceId && s.State == InstanceStates.Active, ct))
            throw EqProblemException.Conflict("positions_active", "Deactivate the active sub mechanisms below this main mechanism first.");
        var mainTarget = active ? InstanceStates.Active : InstanceStates.Deactivated;
        if (main.State != mainTarget)
        {
            AuditLog.Add(db, actor, now, active ? "instance.activate" : "instance.deactivate", "MainMechanismInstance", main.Id.ToString(), id, reason: reason, before: new { state = main.State }, after: new { state = mainTarget });
            main.State = mainTarget;
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, new { instanceId, level = "main", state = main.State });
    }

    // ================================================================ positions (P1-P3, U1-C22)
    private async Task<(Domain.Fleet.SubMechanismInstance Sub, SubMechanismDefinition Def)> UsableSubInstanceAsync(Guid equipmentId, Guid? subInstanceId, CancellationToken ct)
    {
        if (subInstanceId is null) throw EqProblemException.Validation("subInstanceId", "Choose the sub mechanism of this equipment.");
        var sub = await db.SubMechanismInstances.SingleOrDefaultAsync(s => s.Id == subInstanceId, ct) ?? throw EqProblemException.Unprocessable("target_not_in_equipment", "The sub mechanism instance does not exist.");
        // A forged ID of another equipment's instance is refused here; the composite foreign key refuses it again in the database.
        if (sub.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The sub mechanism instance belongs to another equipment item.");
        if (sub.State != InstanceStates.Active) throw EqProblemException.Unprocessable("target_inactive", "The sub mechanism instance is deactivated.");
        var def = await db.SubMechanismDefinitions.Include(d => d.Main).SingleAsync(d => d.Id == sub.SubDefinitionId, ct);
        if (def.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", "A reserved definition cannot hold positions.");
        if (!def.IsActive || !def.Main!.IsActive) throw EqProblemException.Unprocessable("definition_inactive", "The sub mechanism definition is inactive.");
        return (sub, def);
    }

    private static (string Kind, string Uom, decimal? Nominal) KindFields(string? kindIn, string? uomIn, decimal? nominalIn)
    {
        var kind = kindIn ?? PositionKinds.Serialized;
        if (!PositionKinds.All.Contains(kind)) throw EqProblemException.Validation("kind", "serialized or quantityLot.");
        if (kind == PositionKinds.Serialized)
        {
            if (uomIn is not null && uomIn != "ea") throw EqProblemException.Validation("uom", "A serialized position uses ea.");
            return (kind, "ea", 1);
        }
        var uom = Rules.CleanText(uomIn, 16, out _) ?? throw EqProblemException.Validation("uom", "A quantity position needs its unit (rope, set, m, pcs ...).");
        if (nominalIn is <= 0) throw EqProblemException.Validation("nominalQuantity", "Must be positive or unknown.");
        return (kind, uom, nominalIn);
    }

    private static string CheckKey(string? keyIn)
    {
        var key = keyIn?.Trim() ?? "";
        if (!Rules.IsSemanticKey(key)) throw EqProblemException.Validation("semanticKey", "Lowercase segments joined by '.', 2-12 segments, at most 128 characters.");
        if (Rules.IsContainerKey(key)) throw EqProblemException.Validation("semanticKey", "Containers are spatial groups and never part positions.");
        return key;
    }

    public async Task<CommandOutcome> AddPositionAsync(ActorContext actor, Guid id, AddPosition body, CancellationToken ct)
    {
        var e = await LoadEquipmentAsync(id, ct);
        if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no new positions.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne) ?? throw EqProblemException.Validation("name", ne ?? "Name is required.");
        var key = CheckKey(body.SemanticKey);
        var (kind, uom, nominal) = KindFields(body.Kind, body.Uom, body.NominalQuantity);
        var (sub, def) = await UsableSubInstanceAsync(id, body.SubInstanceId, ct);
        if (await db.PartPositions.AnyAsync(p => p.EquipmentId == id && p.SemanticKey == key, ct))
            throw EqProblemException.Conflict("duplicate_semantic_key", "This semantic key already exists on this equipment.");
        var now = clock.UtcNow;
        var p = new PartPosition
        {
            Id = Guid.CreateVersion7(), EquipmentId = id, MainInstanceId = sub.MainInstanceId, SubInstanceId = sub.Id, SemanticKey = key, DisplayName = name,
            PositionKind = kind, Uom = uom, NominalQuantity = nominal, Category = Rules.CleanText(body.Category, 32, out _), State = PositionStates.Draft,
            SourceReferencesJson = Json.Serialize(new { origin = "admin", reference = Rules.CleanText(body.SourceReference, 300, out _) }),
            CreatedUtc = now, CreatedByProfileId = actor.By(),
        };
        db.PartPositions.Add(p);
        e.LastActivityUtc = now;
        AuditLog.Add(db, actor, now, "position.add", "PartPosition", p.Id.ToString(), id, after: new { p.SemanticKey, p.DisplayName, sub = def.Code, p.PositionKind, p.Uom });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, PositionView(p, false, false));
    }

    public async Task<CommandOutcome> EditPositionAsync(ActorContext actor, Guid id, Guid positionId, EditPosition body, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound();
        if (p.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        Versions.Check(db, p, body.Version, x => x.RowVersion, () => PositionView(p, false, false));
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne) ?? throw EqProblemException.Validation("name", ne ?? "Name is required.");
        var referenced = (await ReferencedPositionIdsAsync(id, ct)).Contains(p.Id);
        var history = await db.InstallationEvents.AnyAsync(x => x.PartPositionId == p.Id, ct);
        var before = new { p.SemanticKey, p.DisplayName, p.SubInstanceId, p.PositionKind, p.Uom, p.NominalQuantity, p.Category };
        if (body.SemanticKey is not null && body.SemanticKey.Trim() != p.SemanticKey)
        {
            if (p.State != PositionStates.Draft || referenced) throw EqProblemException.Conflict("position_key_frozen", "The semantic key never changes once the position is confirmed or referenced.");
            var key = CheckKey(body.SemanticKey);
            if (await db.PartPositions.AnyAsync(x => x.EquipmentId == id && x.SemanticKey == key && x.Id != p.Id, ct))
                throw EqProblemException.Conflict("duplicate_semantic_key", "This semantic key already exists on this equipment.");
            p.SemanticKey = key;
        }
        if (body.SubInstanceId is { } newSub && newSub != p.SubInstanceId)
        {
            if (p.State != PositionStates.Draft || referenced) throw EqProblemException.Conflict("ancestors_frozen", "The parent sub mechanism never changes once the position is confirmed or referenced.");
            var (sub, _) = await UsableSubInstanceAsync(id, newSub, ct);
            p.SubInstanceId = sub.Id; p.MainInstanceId = sub.MainInstanceId; // the whole ancestor chain in one statement
        }
        var kindIn = body.Kind ?? p.PositionKind;
        var (kind, uom, nominal) = KindFields(kindIn, body.Uom ?? (kindIn == p.PositionKind ? p.Uom : null), body.NominalQuantity ?? (kindIn == p.PositionKind ? p.NominalQuantity : null));
        if ((kind != p.PositionKind || uom != p.Uom) && history) throw EqProblemException.Conflict("history_exists", "Kind and unit are frozen once installation history exists.");
        p.PositionKind = kind; p.Uom = uom; p.NominalQuantity = nominal;
        p.DisplayName = name;
        if (body.Category is not null) p.Category = Rules.CleanText(body.Category, 32, out _);
        AuditLog.Add(db, actor, clock.UtcNow, "position.edit", "PartPosition", p.Id.ToString(), id, before: before,
            after: new { p.SemanticKey, p.DisplayName, p.SubInstanceId, p.PositionKind, p.Uom, p.NominalQuantity, p.Category });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, PositionView(p, referenced, history));
    }

    public async Task<CommandOutcome> SetPositionStateAsync(ActorContext actor, Guid id, Guid positionId, bool active, VersionReason body, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound();
        if (p.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        Versions.Check(db, p, body.Version, x => x.RowVersion, () => PositionView(p, false, false));
        var reason = Reason(body.Reason);
        var now = clock.UtcNow;
        if (active)
        {
            if (p.State != PositionStates.Deactivated) throw EqProblemException.Conflict("validation_failed", "Only a deactivated position can be reactivated (confirm drafts instead).");
            await UsableSubInstanceAsync(id, p.SubInstanceId, ct);
            p.State = PositionStates.Active;
        }
        else
        {
            if (p.State == PositionStates.Deactivated) return new CommandOutcome(200, PositionView(p, true, false));
            if (p.State == PositionStates.Draft) throw EqProblemException.Conflict("validation_failed", "A draft position is deleted, not deactivated.");
            p.State = PositionStates.Deactivated; // history stays readable; no new work (P3)
        }
        AuditLog.Add(db, actor, now, active ? "position.reactivate" : "position.deactivate", "PartPosition", p.Id.ToString(), id, reason: reason, after: new { state = p.State });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, PositionView(p, true, false));
    }

    public async Task<CommandOutcome> DeletePositionAsync(ActorContext actor, Guid id, Guid positionId, VersionReason body, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound();
        if (p.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        Versions.Check(db, p, body.Version, x => x.RowVersion, () => PositionView(p, false, false));
        var reason = Reason(body.Reason);
        if (p.State != PositionStates.Draft) throw EqProblemException.Conflict("history_exists", "Only a draft position can be deleted; deactivate a confirmed one.");
        if ((await ReferencedPositionIdsAsync(id, ct)).Contains(p.Id)) throw EqProblemException.Conflict("history_exists", "The position is referenced and cannot be deleted.");
        AuditLog.Add(db, actor, clock.UtcNow, "position.delete", "PartPosition", p.Id.ToString(), id, reason: reason, before: new { p.SemanticKey, p.DisplayName, p.State });
        db.PartPositions.Remove(p);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, new { deleted = p.Id });
    }

    /// <summary>
    /// Admin designation of a major spare part with its type and optional per-position life (s16.1, SP01). Writes the register
    /// row (when first designated) and a "designation" history row in the same transaction; condition is never invented.
    /// </summary>
    public async Task<CommandOutcome> SetPositionSparePartAsync(ActorContext actor, Guid id, Guid positionId, PositionSparePart body, CancellationToken ct)
    {
        var p = await db.PartPositions.SingleOrDefaultAsync(x => x.Id == positionId, ct) ?? throw EqProblemException.NotFound();
        if (p.EquipmentId != id) throw EqProblemException.Unprocessable("target_not_in_equipment", "The position belongs to another equipment item.");
        Versions.Check(db, p, body.Version, x => x.RowVersion, () => PositionView(p, false, false));
        var designate = body.IsMajorSparePart ?? throw EqProblemException.Validation("isMajorSparePart", "Required.");
        CheckLife(body.ExpectedLifeMonthsOverride, "expectedLifeMonthsOverride");
        if (designate)
        {
            if (p.State != PositionStates.Active) throw EqProblemException.Unprocessable("position_not_active", "Only an active (confirmed) position can be a major spare part.");
            var typeId = body.SparePartTypeId ?? throw EqProblemException.Validation("sparePartTypeId", "Choose the spare-part type.");
            var type = await db.SparePartTypes.SingleOrDefaultAsync(t => t.Id == typeId, ct) ?? throw EqProblemException.Validation("sparePartTypeId", "Unknown spare-part type.");
            if (!type.IsActive && p.SparePartTypeId != typeId) throw EqProblemException.Validation("sparePartTypeId", "The spare-part type is retired.");
        }
        var before = new { p.IsMajorSparePart, p.SparePartTypeId, p.ExpectedLifeMonthsOverride };
        p.IsMajorSparePart = designate;
        p.SparePartTypeId = designate ? body.SparePartTypeId : p.SparePartTypeId;
        p.ExpectedLifeMonthsOverride = designate ? body.ExpectedLifeMonthsOverride : p.ExpectedLifeMonthsOverride;
        var after = new { p.IsMajorSparePart, p.SparePartTypeId, p.ExpectedLifeMonthsOverride };
        if (before.Equals(after)) return new CommandOutcome(200, PositionView(p, true, false));
        var now = clock.UtcNow;
        var register = await db.SparePartConditions.SingleOrDefaultAsync(r => r.PartPositionId == p.Id, ct);
        if (register is null && designate)
        {
            register = new Domain.Work.SparePartCondition { PartPositionId = p.Id, EquipmentId = id, Condition = null, LastSource = "designation", Revision = 0, UpdatedUtc = now, UpdatedByProfileId = actor.By() };
            db.SparePartConditions.Add(register);
        }
        if (register is not null)
        {
            register.Revision++;
            register.UpdatedUtc = now; register.UpdatedByProfileId = actor.By();
            db.SparePartConditionHistory.Add(new Domain.Work.SparePartConditionHistory
            {
                Id = Guid.CreateVersion7(), PartPositionId = p.Id, EquipmentId = id, Revision = register.Revision, Source = "designation",
                BeforeJson = Json.Serialize(before), AfterJson = Json.Serialize(after), ActorProfileId = actor.By(), OccurredUtc = now,
            });
        }
        AuditLog.Add(db, actor, now, "sparepart.designation", "PartPosition", p.Id.ToString(), id, before: before, after: after);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, PositionView(p, true, false));
    }
}
