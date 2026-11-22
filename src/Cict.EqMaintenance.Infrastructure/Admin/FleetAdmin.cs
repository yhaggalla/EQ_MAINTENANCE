using System.Globalization;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

/// <summary>
/// Admin configuration of equipment types, model families, applicability, position templates, equipment, mechanism instances,
/// positions and spare-part designation (DATA_CONTRACT s3.2-s3.4, s16.1; API_CONTRACT s4.13, s4.19). Invariants enforced here in
/// the application layer; the relational constraints of the P06 migration are the backstop.
/// </summary>
public sealed partial class FleetAdmin(EqDbContext db, IClock clock)
{
    public const int ColomboOffsetMinutes = 330;

    public DateOnly BusinessToday => DateOnly.FromDateTime(clock.UtcNow.AddMinutes(ColomboOffsetMinutes));

    private static string Reason(string? value, bool required = true)
    {
        var r = Rules.CleanText(value, Rules.ReasonMax, out var error);
        if (error is not null) throw EqProblemException.Validation("reason", error);
        if (r is null && required) throw EqProblemException.Unprocessable("reason_required", "A reason is required.");
        return r ?? "";
    }

    // ================================================================ equipment types
    public static object View(EquipmentType t) => new { id = t.Id, code = t.Code, name = t.Name, active = t.IsActive, sortOrder = t.SortOrder, origin = t.Origin, version = Versions.Token(t.RowVersion) };

    public async Task<object> ListTypesAsync(CancellationToken ct) =>
        (await db.EquipmentTypes.AsNoTracking().OrderBy(t => t.SortOrder).ThenBy(t => t.Code).ToListAsync(ct)).Select(View);

    public async Task<CommandOutcome> CreateTypeAsync(ActorContext actor, CreateEquipmentType body, CancellationToken ct)
    {
        var code = body.Code?.Trim() ?? "";
        var errors = new FieldErrors();
        if (!Rules.IsBusinessCode(code) || code.Length > 16) errors.Add("code", "Letters, digits, '-' or '_', at most 16 characters.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var e1);
        if (name is null) errors.Add("name", e1 ?? "Name is required.");
        errors.ThrowIfAny();
        if (await db.EquipmentTypes.AnyAsync(t => t.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", $"Equipment type {code} already exists.");
        var t = new EquipmentType { Id = Guid.CreateVersion7(), Code = code, Name = name!, IsActive = true, SortOrder = body.SortOrder ?? 100, Origin = DataOrigins.Admin };
        db.EquipmentTypes.Add(t);
        AuditLog.Add(db, actor, clock.UtcNow, "equipmentType.create", "EquipmentType", t.Id.ToString(), after: new { t.Code, t.Name, t.SortOrder });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, View(t));
    }

    public async Task<CommandOutcome> EditTypeAsync(ActorContext actor, Guid id, EditEquipmentType body, CancellationToken ct)
    {
        var t = await db.EquipmentTypes.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => View(t));
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var e1) ?? throw EqProblemException.Validation("name", e1 ?? "Name is required.");
        var before = new { t.Name, t.SortOrder };
        t.Name = name;
        t.SortOrder = body.SortOrder ?? t.SortOrder;
        AuditLog.Add(db, actor, clock.UtcNow, "equipmentType.edit", "EquipmentType", t.Id.ToString(), before: before, after: new { t.Name, t.SortOrder });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(t));
    }

    public async Task<CommandOutcome> SetTypeActiveAsync(ActorContext actor, Guid id, bool active, VersionReason body, CancellationToken ct)
    {
        var t = await db.EquipmentTypes.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => View(t));
        var reason = Reason(body.Reason);
        if (t.IsActive != active)
        {
            t.IsActive = active;
            AuditLog.Add(db, actor, clock.UtcNow, active ? "equipmentType.activate" : "equipmentType.deactivate", "EquipmentType", t.Id.ToString(), reason: reason,
                before: new { active = !active }, after: new { active });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, View(t));
    }

    // ================================================================ equipment models
    private async Task<object> ModelViewAsync(EquipmentModel m, CancellationToken ct)
    {
        var type = await db.EquipmentTypes.AsNoTracking().SingleAsync(t => t.Id == m.EquipmentTypeId, ct);
        var templates = await db.PositionTemplates.AsNoTracking().Where(t => t.EquipmentModelId == m.Id).GroupBy(t => t.Status).Select(g => new { g.Key, n = g.Count() }).ToListAsync(ct);
        var applicable = await db.ModelApplicabilities.AsNoTracking().CountAsync(a => a.EquipmentModelId == m.Id && a.State == ApplicabilityStates.Applicable, ct);
        var associated = await db.Equipment.AsNoTracking().CountAsync(e => e.EquipmentModelId == m.Id, ct);
        var scenes = await (from s in db.SceneModels.AsNoTracking()
                            join v in db.SceneModelVersions.AsNoTracking() on s.Id equals v.SceneModelId
                            where s.EquipmentModelId == m.Id
                            orderby v.Version
                            select new { id = v.Id, sceneModelCode = s.Code, version = v.Version, revision = v.ManifestRevision, status = v.Status, registeredUtc = v.RegisteredUtc })
                           .ToListAsync(ct);
        return new
        {
            id = m.Id, code = m.Code, name = m.Name, description = m.Description, status = m.Status, templateRevision = m.TemplateRevision, origin = m.Origin,
            type = new { id = type.Id, code = type.Code, name = type.Name }, version = Versions.Token(m.RowVersion),
            counts = new
            {
                draftTemplates = templates.Where(t => t.Key == TemplateStatuses.Draft).Sum(t => t.n),
                confirmedTemplates = templates.Where(t => t.Key == TemplateStatuses.Confirmed).Sum(t => t.n),
                deactivatedTemplates = templates.Where(t => t.Key == TemplateStatuses.Deactivated).Sum(t => t.n),
                applicableSubs = applicable, associatedEquipment = associated,
            },
            sceneVersions = scenes,
        };
    }

    public async Task<object> ListModelsAsync(CancellationToken ct)
    {
        var models = await db.EquipmentModels.AsNoTracking().OrderBy(m => m.Code).ToListAsync(ct);
        var list = new List<object>();
        foreach (var m in models) list.Add(await ModelViewAsync(m, ct));
        return list;
    }

    public async Task<object> GetModelAsync(Guid id, CancellationToken ct) =>
        await ModelViewAsync(await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(m => m.Id == id, ct) ?? throw EqProblemException.NotFound(), ct);

    public async Task<CommandOutcome> CreateModelAsync(ActorContext actor, CreateEquipmentModel body, CancellationToken ct)
    {
        var code = body.Code?.Trim() ?? "";
        var errors = new FieldErrors();
        if (!Rules.IsBusinessCode(code)) errors.Add("code", "Letters, digits, '-' or '_', at most 32 characters.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var e1);
        if (name is null) errors.Add("name", e1 ?? "Name is required.");
        var description = Rules.CleanText(body.Description, Rules.NoteMax, out var e2);
        if (e2 is not null) errors.Add("description", e2);
        if (body.EquipmentTypeId is null) errors.Add("equipmentTypeId", "The equipment type is required.");
        errors.ThrowIfAny();
        var type = await db.EquipmentTypes.SingleOrDefaultAsync(t => t.Id == body.EquipmentTypeId, ct) ?? throw EqProblemException.Validation("equipmentTypeId", "Unknown equipment type.");
        if (!type.IsActive) throw EqProblemException.Validation("equipmentTypeId", "The equipment type is inactive.");
        if (await db.EquipmentModels.AnyAsync(m => m.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", $"Model {code} already exists.");
        var m = new EquipmentModel { Id = Guid.CreateVersion7(), Code = code, Name = name!, Description = description, EquipmentTypeId = type.Id, Status = ModelStatuses.Draft, Origin = DataOrigins.Admin };
        db.EquipmentModels.Add(m);
        AuditLog.Add(db, actor, clock.UtcNow, "equipmentModel.create", "EquipmentModel", m.Id.ToString(), after: new { m.Code, m.Name, type = type.Code });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, await ModelViewAsync(m, ct));
    }

    public async Task<CommandOutcome> EditModelAsync(ActorContext actor, Guid id, EditEquipmentModel body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, m, body.Version, x => x.RowVersion, () => new { id = m.Id, version = Versions.Token(m.RowVersion) });
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var e1) ?? throw EqProblemException.Validation("name", e1 ?? "Name is required.");
        var description = Rules.CleanText(body.Description, Rules.NoteMax, out var e2);
        if (e2 is not null) throw EqProblemException.Validation("description", e2);
        var before = new { m.Name, m.Description };
        m.Name = name; m.Description = description;
        AuditLog.Add(db, actor, clock.UtcNow, "equipmentModel.edit", "EquipmentModel", m.Id.ToString(), before: before, after: new { m.Name, m.Description });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await ModelViewAsync(m, ct));
    }

    /// <summary>Activation requires a reviewed template: at least one confirmed position template, each on an active, applicable sub (T2).</summary>
    public async Task<CommandOutcome> SetModelStatusAsync(ActorContext actor, Guid id, string target, VersionReason body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, m, body.Version, x => x.RowVersion, () => new { id = m.Id, status = m.Status, version = Versions.Token(m.RowVersion) });
        var reason = Reason(body.Reason);
        if (m.Status == target) return new CommandOutcome(200, await ModelViewAsync(m, ct));
        if (target == ModelStatuses.Active)
        {
            var confirmed = await db.PositionTemplates.Where(t => t.EquipmentModelId == id && t.Status == TemplateStatuses.Confirmed).Select(t => t.SubDefinitionId).Distinct().ToListAsync(ct);
            if (confirmed.Count == 0) throw EqProblemException.Unprocessable("template_not_reviewed", "Confirm at least one position template before activating the model.");
            var applicable = await ApplicableSubIdsAsync(id, ct);
            if (confirmed.Any(s => !applicable.Contains(s)))
                throw EqProblemException.Unprocessable("template_not_reviewed", "Every confirmed template must be on an active sub mechanism marked applicable for this model.");
        }
        var before = m.Status;
        m.Status = target;
        AuditLog.Add(db, actor, clock.UtcNow, "equipmentModel." + (target == ModelStatuses.Active ? "activate" : "retire"), "EquipmentModel", m.Id.ToString(), reason: reason,
            before: new { status = before }, after: new { status = target });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await ModelViewAsync(m, ct));
    }

    private async Task<HashSet<Guid>> ApplicableSubIdsAsync(Guid modelId, CancellationToken ct) =>
        (await (from a in db.ModelApplicabilities
                join s in db.SubMechanismDefinitions on a.SubDefinitionId equals s.Id
                join mn in db.MainMechanismDefinitions on s.MainDefinitionId equals mn.Id
                where a.EquipmentModelId == modelId && a.State == ApplicabilityStates.Applicable && s.IsActive && !s.IsReserved && mn.IsActive
                select s.Id).ToListAsync(ct)).ToHashSet();

    // ================================================================ applicability (SRC04)
    public async Task<object> GetApplicabilityAsync(Guid modelId, CancellationToken ct)
    {
        var m = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        var rows = await db.ModelApplicabilities.AsNoTracking().Where(a => a.EquipmentModelId == modelId).ToDictionaryAsync(a => a.SubDefinitionId, ct);
        var usage = await db.PositionTemplates.AsNoTracking().Where(t => t.EquipmentModelId == modelId && t.Status != TemplateStatuses.Deactivated)
            .GroupBy(t => t.SubDefinitionId).Select(g => new { g.Key, n = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.n, ct);
        var subs = await db.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).OrderBy(s => s.Code).ToListAsync(ct);
        return new
        {
            model = new { id = m.Id, code = m.Code, version = Versions.Token(m.RowVersion), templateRevision = m.TemplateRevision },
            entries = subs.Select(s =>
            {
                rows.TryGetValue(s.Id, out var a);
                return new
                {
                    subDefinitionId = s.Id, code = s.Code, name = s.Name, mainCode = s.Main!.Code, mainName = s.Main.Name, active = s.IsActive && s.Main.IsActive,
                    reserved = s.IsReserved, state = a?.State ?? ApplicabilityStates.Unknown, stored = a is not null, note = a?.Note, sourceReference = a?.SourceReference,
                    updatedUtc = a?.UpdatedUtc, templatesUsing = usage.GetValueOrDefault(s.Id),
                };
            }),
        };
    }

    /// <summary>Full replacement; increments TemplateRevision; never touches equipment, instances, positions or jobs (T1).</summary>
    public async Task<CommandOutcome> ReplaceApplicabilityAsync(ActorContext actor, Guid modelId, ReplaceApplicability body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, m, body.Version, x => x.RowVersion, () => new { id = m.Id, templateRevision = m.TemplateRevision, version = Versions.Token(m.RowVersion) });
        var entries = body.Entries ?? throw EqProblemException.Validation("entries", "Entries are required (an empty list clears every decision).");
        var subs = await db.SubMechanismDefinitions.Include(s => s.Main).ToDictionaryAsync(s => s.Id, ct);
        var errors = new FieldErrors();
        var seen = new HashSet<Guid>();
        for (var i = 0; i < entries.Count; i++)
        {
            var e = entries[i];
            if (e.SubDefinitionId is not { } sid || !subs.TryGetValue(sid, out var def)) { errors.Add($"entries[{i}].subDefinitionId", "Unknown sub definition."); continue; }
            if (!seen.Add(sid)) errors.Add($"entries[{i}].subDefinitionId", "Listed twice.");
            if (e.State is null || !ApplicabilityStates.All.Contains(e.State)) errors.Add($"entries[{i}].state", "applicable, notApplicable or unknown.");
            if (e.State == ApplicabilityStates.Applicable && (def.IsReserved || !def.IsActive || !def.Main!.IsActive))
                errors.Add($"entries[{i}].state", $"{def.Code} is reserved or inactive and cannot be applicable.");
            Rules.CleanText(e.Note, 2000, out var ne); if (ne is not null) errors.Add($"entries[{i}].note", ne);
            Rules.CleanText(e.SourceReference, 300, out var se); if (se is not null) errors.Add($"entries[{i}].sourceReference", se);
        }
        errors.ThrowIfAny();

        var now = clock.UtcNow;
        var existing = await db.ModelApplicabilities.Where(a => a.EquipmentModelId == modelId).ToDictionaryAsync(a => a.SubDefinitionId, ct);
        var changes = new List<object>();
        foreach (var e in entries)
        {
            var sid = e.SubDefinitionId!.Value;
            var note = Rules.CleanText(e.Note, 2000, out _);
            var source = Rules.CleanText(e.SourceReference, 300, out _);
            if (existing.Remove(sid, out var cur))
            {
                if (cur.State == e.State && cur.Note == note && cur.SourceReference == source) continue;
                changes.Add(new { code = subs[sid].Code, from = cur.State, to = e.State });
                cur.State = e.State!; cur.Note = note; cur.SourceReference = source; cur.UpdatedByProfileId = actor.By(); cur.UpdatedUtc = now;
            }
            else
            {
                if (e.State == ApplicabilityStates.Unknown && note is null && source is null) continue; // absence already means unknown
                changes.Add(new { code = subs[sid].Code, from = ApplicabilityStates.Unknown, to = e.State });
                db.ModelApplicabilities.Add(new ModelApplicability { EquipmentModelId = modelId, SubDefinitionId = sid, State = e.State!, Note = note, SourceReference = source, UpdatedByProfileId = actor.By(), UpdatedUtc = now });
            }
        }
        foreach (var removed in existing.Values)
        {
            changes.Add(new { code = subs[removed.SubDefinitionId].Code, from = removed.State, to = ApplicabilityStates.Unknown });
            db.ModelApplicabilities.Remove(removed);
        }
        if (changes.Count > 0)
        {
            m.TemplateRevision++;
            AuditLog.Add(db, actor, now, "equipmentModel.applicability", "EquipmentModel", m.Id.ToString(), after: new { templateRevision = m.TemplateRevision, changes });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, await GetApplicabilityAsync(modelId, ct));
    }

    // ================================================================ position templates (B-08, T1-T3)
    public static object View(PositionTemplate t, SubMechanismDefinition sub, MainMechanismDefinition main, string applicability, int instantiated) => new
    {
        id = t.Id, semanticKey = t.SemanticKey, subDefinitionId = sub.Id, subCode = sub.Code, subName = sub.Name, mainCode = main.Code, mainName = main.Name,
        displayName = t.DisplayName, kind = t.PositionKind, category = t.Category, uom = t.DefaultUom, nominalQuantity = t.NominalQuantity,
        sources = JsonDocument.Parse(t.SourceReferencesJson).RootElement.Clone(), status = t.Status, sortOrder = t.SortOrder,
        sparePartTypeId = t.SparePartTypeId, applicability, instantiatedPositions = instantiated, version = Versions.Token(t.RowVersion),
    };

    public async Task<object> ListTemplatesAsync(Guid modelId, CancellationToken ct)
    {
        var m = await db.EquipmentModels.AsNoTracking().SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        var templates = await db.PositionTemplates.AsNoTracking().Where(t => t.EquipmentModelId == modelId).OrderBy(t => t.SortOrder).ThenBy(t => t.SemanticKey).ToListAsync(ct);
        var subs = await db.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).ToDictionaryAsync(s => s.Id, ct);
        var app = await db.ModelApplicabilities.AsNoTracking().Where(a => a.EquipmentModelId == modelId).ToDictionaryAsync(a => a.SubDefinitionId, a => a.State, ct);
        var used = await (from p in db.PartPositions.AsNoTracking()
                          join t in db.PositionTemplates.AsNoTracking() on p.PositionTemplateId equals t.Id
                          where t.EquipmentModelId == modelId
                          group p by t.Id into g
                          select new { g.Key, n = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.n, ct);
        return new
        {
            model = new { id = m.Id, code = m.Code, status = m.Status, templateRevision = m.TemplateRevision, version = Versions.Token(m.RowVersion) },
            templates = templates.Select(t => View(t, subs[t.SubDefinitionId], subs[t.SubDefinitionId].Main!, app.GetValueOrDefault(t.SubDefinitionId, ApplicabilityStates.Unknown), used.GetValueOrDefault(t.Id))),
        };
    }

    /// <summary>
    /// T3: creates draft templates from the manifest's position nodes (key, classification, label, kind, provenance and drawing
    /// sources). Existing keys are reported, never overwritten. Nothing is confirmed or instantiated here.
    /// </summary>
    public async Task<CommandOutcome> GenerateFromSceneAsync(ActorContext actor, Guid modelId, GenerateTemplates body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        if (body.SceneModelVersionId is not { } versionId) throw EqProblemException.Validation("sceneModelVersionId", "Choose a registered scene version.");
        var version = await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
                             where v.Id == versionId select new { v, s }).SingleOrDefaultAsync(ct)
            ?? throw EqProblemException.Validation("sceneModelVersionId", "Unknown scene version.");
        if (version.s.EquipmentModelId != modelId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The scene version belongs to another equipment model.");
        if (version.v.Status is not (SceneVersionStatuses.Validated or SceneVersionStatuses.Active))
            throw EqProblemException.Unprocessable("scene_not_validated", "Only a validated scene version can generate templates.");

        var nodes = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == versionId && n.Kind == SceneNodeKinds.Position).OrderBy(n => n.SortOrder).ToListAsync(ct);
        var subs = await db.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).ToDictionaryAsync(s => s.Code, StringComparer.Ordinal, ct);
        var existing = (await db.PositionTemplates.Where(t => t.EquipmentModelId == modelId).Select(t => t.SemanticKey).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        var maxSort = await db.PositionTemplates.Where(t => t.EquipmentModelId == modelId).Select(t => (int?)t.SortOrder).MaxAsync(ct) ?? 0;
        var now = clock.UtcNow;
        var created = 0;
        var skippedExisting = new List<string>();
        var skippedDefinition = new List<object>();
        foreach (var n in nodes)
        {
            if (existing.Contains(n.NodeKey)) { skippedExisting.Add(n.NodeKey); continue; }
            if (n.SubCode is null || !subs.TryGetValue(n.SubCode, out var sub) || sub.Main!.Code != n.MainCode || sub.IsReserved || !sub.IsActive)
            {
                skippedDefinition.Add(new { key = n.NodeKey, main = n.MainCode, sub = n.SubCode, reason = "classification is not an active, non-reserved sub definition" });
                continue;
            }
            var kind = n.PositionKind == PositionKinds.QuantityLot ? PositionKinds.QuantityLot : PositionKinds.Serialized;
            var uom = kind == PositionKinds.Serialized ? "ea" : (n.Uom ?? "set");
            var sources = new
            {
                origin = "sceneManifest", sceneModelVersionId = versionId, sceneVersion = version.v.Version, manifestRevision = version.v.ManifestRevision,
                nodeKey = n.NodeKey, label = n.Label,
                provenance = n.ProvenanceJson is null ? (JsonElement?)null : JsonDocument.Parse(n.ProvenanceJson).RootElement.Clone(),
            };
            var json = Json.Serialize(sources);
            if (json.Length > 4000) json = Json.Serialize(new { sources.origin, sources.sceneModelVersionId, sources.sceneVersion, sources.nodeKey, sources.label, provenanceTruncated = true });
            db.PositionTemplates.Add(new PositionTemplate
            {
                Id = Guid.CreateVersion7(), EquipmentModelId = modelId, SemanticKey = n.NodeKey, SubDefinitionId = sub.Id,
                DisplayName = n.Label.Length > 200 ? n.Label[..200] : n.Label, PositionKind = kind, Category = n.Category, DefaultUom = uom,
                NominalQuantity = kind == PositionKinds.Serialized ? 1 : null, SourceReferencesJson = json, Status = TemplateStatuses.Draft,
                SortOrder = maxSort + (++created) * 10, CreatedUtc = now,
            });
            existing.Add(n.NodeKey);
        }
        if (created > 0) m.TemplateRevision++;
        var result = new { created, skippedExisting = skippedExisting.Count, skippedExistingKeys = skippedExisting, skippedDefinition, templateRevision = m.TemplateRevision, positionNodes = nodes.Count };
        AuditLog.Add(db, actor, now, "positionTemplate.generate", "EquipmentModel", m.Id.ToString(), after: new { created, skippedExisting = skippedExisting.Count, skippedDefinition = skippedDefinition.Count, sceneModelVersionId = versionId, m.TemplateRevision });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, result);
    }

    public async Task<CommandOutcome> CreateTemplateAsync(ActorContext actor, Guid modelId, CreateTemplate body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        var (key, sub, name, kind, uom, nominal, category) = await ValidateTemplateFieldsAsync(body.SemanticKey, body.SubDefinitionId, body.DisplayName, body.PositionKind, body.Uom, body.NominalQuantity, body.Category, ct);
        if (await db.PositionTemplates.AnyAsync(t => t.EquipmentModelId == modelId && t.SemanticKey == key, ct))
            throw EqProblemException.Conflict("duplicate_semantic_key", "This semantic key already exists in the model template.");
        var source = Rules.CleanText(body.SourceReference, 300, out _);
        var maxSort = await db.PositionTemplates.Where(t => t.EquipmentModelId == modelId).Select(t => (int?)t.SortOrder).MaxAsync(ct) ?? 0;
        var t = new PositionTemplate
        {
            Id = Guid.CreateVersion7(), EquipmentModelId = modelId, SemanticKey = key, SubDefinitionId = sub.Id, DisplayName = name, PositionKind = kind,
            Category = category, DefaultUom = uom, NominalQuantity = nominal, Status = TemplateStatuses.Draft, SortOrder = maxSort + 10, CreatedUtc = clock.UtcNow,
            SourceReferencesJson = Json.Serialize(new { origin = "admin", reference = source }),
        };
        db.PositionTemplates.Add(t);
        m.TemplateRevision++;
        AuditLog.Add(db, actor, clock.UtcNow, "positionTemplate.create", "PositionTemplate", t.Id.ToString(), after: new { t.SemanticKey, sub = sub.Code, t.DisplayName, m.TemplateRevision });
        await db.SaveChangesAsync(ct);
        var state = await db.ModelApplicabilities.Where(a => a.EquipmentModelId == modelId && a.SubDefinitionId == sub.Id).Select(a => a.State).SingleOrDefaultAsync(ct) ?? ApplicabilityStates.Unknown;
        return new CommandOutcome(201, View(t, sub, sub.Main!, state, 0));
    }

    public async Task<CommandOutcome> EditTemplateAsync(ActorContext actor, Guid modelId, Guid templateId, EditTemplate body, CancellationToken ct)
    {
        var t = await db.PositionTemplates.SingleOrDefaultAsync(x => x.Id == templateId && x.EquipmentModelId == modelId, ct) ?? throw EqProblemException.NotFound();
        var m = await db.EquipmentModels.SingleAsync(x => x.Id == modelId, ct);
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => new { id = t.Id, status = t.Status, version = Versions.Token(t.RowVersion) });
        var instantiated = await db.PartPositions.AnyAsync(p => p.PositionTemplateId == templateId, ct);
        var (key, sub, name, kind, uom, nominal, category) = await ValidateTemplateFieldsAsync(body.SemanticKey, body.SubDefinitionId, body.DisplayName, body.PositionKind, body.Uom, body.NominalQuantity, body.Category, ct);
        var before = new { t.SemanticKey, t.SubDefinitionId, t.DisplayName, t.PositionKind, t.DefaultUom, t.NominalQuantity, t.Category };
        if (t.Status != TemplateStatuses.Draft)
        {
            // Confirmed templates: display name only; structural fields change by deactivating and adding a new row.
            if (key != t.SemanticKey || sub.Id != t.SubDefinitionId || kind != t.PositionKind || uom != t.DefaultUom || nominal != t.NominalQuantity)
                throw EqProblemException.Conflict("template_frozen", "Only the display name of a confirmed template can change; deactivate it and add a new template instead.");
        }
        if (instantiated && key != t.SemanticKey) throw EqProblemException.Conflict("position_key_frozen", "The key of a template that was instantiated never changes.");
        if (key != t.SemanticKey && await db.PositionTemplates.AnyAsync(x => x.EquipmentModelId == modelId && x.SemanticKey == key && x.Id != templateId, ct))
            throw EqProblemException.Conflict("duplicate_semantic_key", "This semantic key already exists in the model template.");
        t.SemanticKey = key; t.SubDefinitionId = sub.Id; t.DisplayName = name; t.PositionKind = kind; t.DefaultUom = uom; t.NominalQuantity = nominal; t.Category = category;
        m.TemplateRevision++;
        AuditLog.Add(db, actor, clock.UtcNow, "positionTemplate.edit", "PositionTemplate", t.Id.ToString(), before: before,
            after: new { t.SemanticKey, t.SubDefinitionId, t.DisplayName, t.PositionKind, t.DefaultUom, t.NominalQuantity, t.Category, m.TemplateRevision });
        await db.SaveChangesAsync(ct);
        var app = await db.ModelApplicabilities.Where(a => a.EquipmentModelId == modelId && a.SubDefinitionId == sub.Id).Select(a => a.State).SingleOrDefaultAsync(ct) ?? ApplicabilityStates.Unknown;
        return new CommandOutcome(200, View(t, sub, sub.Main!, app, await db.PartPositions.CountAsync(p => p.PositionTemplateId == templateId, ct)));
    }

    /// <summary>Confirms draft templates; each sub definition must be active and applicable for the model (T2). All or nothing.</summary>
    public async Task<CommandOutcome> ConfirmTemplatesAsync(ActorContext actor, Guid modelId, ConfirmTemplates body, CancellationToken ct)
    {
        var m = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Id == modelId, ct) ?? throw EqProblemException.NotFound();
        var ids = body.TemplateIds ?? throw EqProblemException.Validation("templateIds", "Choose the templates to confirm.");
        var templates = await db.PositionTemplates.Where(t => t.EquipmentModelId == modelId && ids.Contains(t.Id)).ToListAsync(ct);
        if (templates.Count != ids.Distinct().Count()) throw EqProblemException.Unprocessable("target_not_in_equipment", "A template does not belong to this model.");
        var applicable = await ApplicableSubIdsAsync(modelId, ct);
        var subs = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(s => s.Id, ct);
        var refused = templates.Where(t => t.Status == TemplateStatuses.Draft && !applicable.Contains(t.SubDefinitionId))
            .Select(t => new { t.SemanticKey, subCode = subs[t.SubDefinitionId].Code }).ToList();
        if (refused.Count > 0)
            throw new EqProblemException(422, "definition_not_applicable", "Mark these sub mechanisms applicable for the model (or fix the template) before confirming.")
            {
                Extensions = new Dictionary<string, object?> { ["templates"] = refused.Take(50), ["subCodes"] = refused.Select(r => r.subCode).Distinct().Order() },
            };
        var confirmed = 0;
        foreach (var t in templates.Where(t => t.Status == TemplateStatuses.Draft)) { t.Status = TemplateStatuses.Confirmed; confirmed++; }
        if (confirmed > 0)
        {
            m.TemplateRevision++;
            AuditLog.Add(db, actor, clock.UtcNow, "positionTemplate.confirm", "EquipmentModel", m.Id.ToString(), after: new { confirmed, m.TemplateRevision });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, new { confirmed, templateRevision = m.TemplateRevision });
    }

    public async Task<CommandOutcome> DeactivateTemplateAsync(ActorContext actor, Guid modelId, Guid templateId, VersionReason body, CancellationToken ct)
    {
        var t = await db.PositionTemplates.SingleOrDefaultAsync(x => x.Id == templateId && x.EquipmentModelId == modelId, ct) ?? throw EqProblemException.NotFound();
        var m = await db.EquipmentModels.SingleAsync(x => x.Id == modelId, ct);
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => new { id = t.Id, status = t.Status, version = Versions.Token(t.RowVersion) });
        var reason = Reason(body.Reason);
        if (t.Status != TemplateStatuses.Deactivated)
        {
            var before = t.Status;
            t.Status = TemplateStatuses.Deactivated;
            m.TemplateRevision++;
            // Existing equipment positions created from this row are not touched (T1, P4).
            AuditLog.Add(db, actor, clock.UtcNow, "positionTemplate.deactivate", "PositionTemplate", t.Id.ToString(), reason: reason, before: new { status = before }, after: new { status = t.Status, m.TemplateRevision });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, new { id = t.Id, status = t.Status, templateRevision = m.TemplateRevision, version = Versions.Token(t.RowVersion) });
    }

    public async Task<CommandOutcome> SetTemplateSparePartAsync(ActorContext actor, Guid modelId, Guid templateId, TemplateSparePart body, CancellationToken ct)
    {
        var t = await db.PositionTemplates.SingleOrDefaultAsync(x => x.Id == templateId && x.EquipmentModelId == modelId, ct) ?? throw EqProblemException.NotFound();
        var m = await db.EquipmentModels.SingleAsync(x => x.Id == modelId, ct);
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => new { id = t.Id, sparePartTypeId = t.SparePartTypeId, version = Versions.Token(t.RowVersion) });
        if (body.SparePartTypeId is { } typeId)
        {
            var type = await db.SparePartTypes.SingleOrDefaultAsync(x => x.Id == typeId, ct) ?? throw EqProblemException.Validation("sparePartTypeId", "Unknown spare-part type.");
            if (!type.IsActive) throw EqProblemException.Validation("sparePartTypeId", "The spare-part type is retired.");
        }
        if (t.SparePartTypeId != body.SparePartTypeId)
        {
            var before = t.SparePartTypeId;
            t.SparePartTypeId = body.SparePartTypeId;
            m.TemplateRevision++;
            // Existing positions keep their own designation (T1, SP01).
            AuditLog.Add(db, actor, clock.UtcNow, "positionTemplate.sparePart", "PositionTemplate", t.Id.ToString(), before: new { sparePartTypeId = before }, after: new { t.SparePartTypeId, m.TemplateRevision });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, new { id = t.Id, sparePartTypeId = t.SparePartTypeId, templateRevision = m.TemplateRevision, version = Versions.Token(t.RowVersion) });
    }

    private async Task<(string Key, SubMechanismDefinition Sub, string Name, string Kind, string Uom, decimal? Nominal, string? Category)> ValidateTemplateFieldsAsync(
        string? keyIn, Guid? subId, string? nameIn, string? kindIn, string? uomIn, decimal? nominalIn, string? categoryIn, CancellationToken ct)
    {
        var errors = new FieldErrors();
        var key = keyIn?.Trim() ?? "";
        if (!Rules.IsSemanticKey(key)) errors.Add("semanticKey", "Lowercase segments joined by '.', 2-12 segments, at most 128 characters.");
        else if (Rules.IsContainerKey(key)) errors.Add("semanticKey", "Containers are spatial groups and never part positions.");
        var name = Rules.CleanText(nameIn, Rules.NameMax, out var ne);
        if (name is null) errors.Add("displayName", ne ?? "Display name is required.");
        var kind = kindIn ?? PositionKinds.Serialized;
        if (!PositionKinds.All.Contains(kind)) errors.Add("positionKind", "serialized or quantityLot.");
        var uom = kind == PositionKinds.Serialized ? "ea" : Rules.CleanText(uomIn, 16, out _) ?? "set";
        if (kind == PositionKinds.Serialized && uomIn is not null && uomIn != "ea") errors.Add("uom", "A serialized position uses ea.");
        decimal? nominal = kind == PositionKinds.Serialized ? 1 : nominalIn;
        if (nominal is <= 0) errors.Add("nominalQuantity", "Must be positive or unknown.");
        var category = Rules.CleanText(categoryIn, 32, out _);
        if (subId is null) errors.Add("subDefinitionId", "The sub mechanism is required.");
        errors.ThrowIfAny();
        var sub = await db.SubMechanismDefinitions.Include(s => s.Main).SingleOrDefaultAsync(s => s.Id == subId, ct) ?? throw EqProblemException.Validation("subDefinitionId", "Unknown sub mechanism.");
        if (sub.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", "A reserved definition cannot be used for templates.");
        if (!sub.IsActive || !sub.Main!.IsActive) throw EqProblemException.Unprocessable("definition_inactive", "The sub mechanism is inactive.");
        return (key, sub, name!, kind, uom, nominal, category);
    }

    // ================================================================ spare-part types and settings (s16.1, s16.2)
    public static object View(SparePartType t) => new { id = t.Id, code = t.Code, name = t.Name, defaultExpectedLifeMonths = t.DefaultExpectedLifeMonths, active = t.IsActive, sortOrder = t.SortOrder, version = Versions.Token(t.RowVersion) };

    public async Task<object> ListSparePartTypesAsync(CancellationToken ct) =>
        (await db.SparePartTypes.AsNoTracking().OrderBy(t => t.SortOrder).ThenBy(t => t.Code).ToListAsync(ct)).Select(View);

    private static void CheckLife(int? life, string field)
    {
        if (life is < 1 or > 600) throw EqProblemException.Validation(field, "Expected life is 1 to 600 months, or unknown.");
    }

    public async Task<CommandOutcome> CreateSparePartTypeAsync(ActorContext actor, CreateSparePartType body, CancellationToken ct)
    {
        var code = body.Code?.Trim() ?? "";
        if (!Rules.IsLowerCode(code, 32)) throw EqProblemException.Validation("code", "Lowercase letters, digits and '-', at most 32 characters.");
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne) ?? throw EqProblemException.Validation("name", ne ?? "Name is required.");
        CheckLife(body.DefaultExpectedLifeMonths, "defaultExpectedLifeMonths");
        if (await db.SparePartTypes.AnyAsync(t => t.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", $"Spare-part type {code} already exists.");
        var t = new SparePartType { Id = Guid.CreateVersion7(), Code = code, Name = name, DefaultExpectedLifeMonths = body.DefaultExpectedLifeMonths, IsActive = true, SortOrder = body.SortOrder ?? 100 };
        db.SparePartTypes.Add(t);
        AuditLog.Add(db, actor, clock.UtcNow, "sparepart.type.create", "SparePartType", t.Id.ToString(), after: new { t.Code, t.Name, t.DefaultExpectedLifeMonths });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, View(t));
    }

    public async Task<CommandOutcome> EditSparePartTypeAsync(ActorContext actor, Guid id, EditSparePartType body, CancellationToken ct)
    {
        var t = await db.SparePartTypes.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => View(t));
        var name = Rules.CleanText(body.Name, Rules.NameMax, out var ne) ?? throw EqProblemException.Validation("name", ne ?? "Name is required.");
        CheckLife(body.DefaultExpectedLifeMonths, "defaultExpectedLifeMonths");
        var before = new { t.Name, t.DefaultExpectedLifeMonths, t.SortOrder };
        t.Name = name; t.DefaultExpectedLifeMonths = body.DefaultExpectedLifeMonths; t.SortOrder = body.SortOrder ?? t.SortOrder;
        AuditLog.Add(db, actor, clock.UtcNow, "sparepart.type.edit", "SparePartType", t.Id.ToString(), before: before, after: new { t.Name, t.DefaultExpectedLifeMonths, t.SortOrder });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, View(t));
    }

    public async Task<CommandOutcome> SetSparePartTypeActiveAsync(ActorContext actor, Guid id, bool active, VersionReason body, CancellationToken ct)
    {
        var t = await db.SparePartTypes.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw EqProblemException.NotFound();
        Versions.Check(db, t, body.Version, x => x.RowVersion, () => View(t));
        var reason = Reason(body.Reason);
        if (t.IsActive != active)
        {
            t.IsActive = active;
            AuditLog.Add(db, actor, clock.UtcNow, active ? "sparepart.type.activate" : "sparepart.type.retire", "SparePartType", t.Id.ToString(), reason: reason, before: new { active = !active }, after: new { active });
            await db.SaveChangesAsync(ct);
        }
        return new CommandOutcome(200, View(t));
    }

    public async Task<object> GetSettingsAsync(CancellationToken ct)
    {
        var s = await db.EqSettings.AsNoTracking().SingleOrDefaultAsync(ct);
        return new
        {
            sparePartDueSoonDays = s?.SparePartDueSoonDays ?? EqSettings.DefaultSparePartDueSoonDays,
            fleetRefreshSeconds = s?.FleetRefreshSeconds ?? EqSettings.DefaultFleetRefreshSeconds,
            stored = s is not null, version = s is null ? null : Versions.Token(s.RowVersion),
        };
    }

    public async Task<CommandOutcome> EditSettingsAsync(ActorContext actor, EditEqSettings body, CancellationToken ct)
    {
        var errors = new FieldErrors();
        if (body.SparePartDueSoonDays is not (>= 1 and <= 365)) errors.Add("sparePartDueSoonDays", "1 to 365 days.");
        if (body.FleetRefreshSeconds is not (>= 15 and <= 3600)) errors.Add("fleetRefreshSeconds", "15 to 3600 seconds.");
        errors.ThrowIfAny();
        var s = await db.EqSettings.SingleOrDefaultAsync(ct);
        object? before = null;
        if (s is null)
        {
            if (body.Version is not null) throw EqProblemException.Conflict("version_conflict", "The settings changed before your update was saved.", await GetSettingsAsync(ct));
            s = new EqSettings { Id = 1 };
            db.EqSettings.Add(s);
        }
        else
        {
            Versions.Check(db, s, body.Version, x => x.RowVersion, () => new { s.SparePartDueSoonDays, s.FleetRefreshSeconds, version = Versions.Token(s.RowVersion) });
            before = new { s.SparePartDueSoonDays, s.FleetRefreshSeconds };
        }
        s.SparePartDueSoonDays = body.SparePartDueSoonDays!.Value; s.FleetRefreshSeconds = body.FleetRefreshSeconds!.Value;
        s.UpdatedUtc = clock.UtcNow; s.UpdatedByProfileId = actor.By();
        AuditLog.Add(db, actor, clock.UtcNow, "settings.eq.edit", "EqSettings", "1", before: before, after: new { s.SparePartDueSoonDays, s.FleetRefreshSeconds });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await GetSettingsAsync(ct));
    }

    internal static DateOnly? ParseDate(string? value, string field)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (!DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            throw EqProblemException.Validation(field, "Use YYYY-MM-DD.");
        return d;
    }
}
