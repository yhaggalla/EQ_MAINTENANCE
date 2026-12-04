using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Admin;

/// <summary>
/// Per-equipment scene binding (DATA_CONTRACT s10.5, B1-B8; VIS05). Proposals use exact key equality only; validation writes a
/// draft binding with its report; activation stores it atomically and supersedes the previous one. A binding never changes any
/// position, installation, job or history row, and two equipment items bound to one version keep independent identities.
/// Repair-U2ad: a request without mappings and noVisual carries over the active binding's Admin mappings and noVisual notes and marks
/// the workbook-list parts without an exact-key node as noVisual; exact-key proposals and every check stay as they are.
/// Repair-U2ae: on QC scene version 4 (the reviewed versions of the alias list), those defaults first bind the workbook-list rows of the alias list to their existing
/// model part (Admin mapping); the rest stays as above.
/// </summary>
public sealed class SceneBindingAdmin(EqDbContext db, IClock clock)
{
    /// <summary>Repair-U2ad: the noVisual note a default binding gives a workbook-list part without its own model part.</summary>
    public const string WorkbookNoVisualNote = "Workbook list part without its own model part; shown at its Sub Assembly anchor";

    public async Task<object> ListSceneVersionsAsync(CancellationToken ct) =>
        await (from v in db.SceneModelVersions.AsNoTracking()
               join s in db.SceneModels.AsNoTracking() on v.SceneModelId equals s.Id
               join m in db.EquipmentModels.AsNoTracking() on s.EquipmentModelId equals m.Id
               orderby s.Code, v.Version
               select new
               {
                   id = v.Id, sceneModelCode = s.Code, equipmentModelId = m.Id, equipmentModelCode = m.Code, version = v.Version, revision = v.ManifestRevision,
                   status = v.Status, registeredUtc = v.RegisteredUtc, assetSha256 = v.AssetSha256, manifestSha256 = v.ManifestSha256, triangles = v.TriangleCount,
                   nodes = db.SceneNodes.Count(n => n.SceneModelVersionId == v.Id),
                   report = v.ValidationReportJson,
               }).ToListAsync(ct);

    public async Task<object> GetAsync(Guid equipmentId, CancellationToken ct)
    {
        _ = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(e => e.Id == equipmentId, ct) ?? throw EqProblemException.NotFound();
        var bindings = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.EquipmentId == equipmentId).OrderByDescending(b => b.CreatedUtc).Take(10).ToListAsync(ct);
        var ids = bindings.Select(b => b.Id).ToList();
        var counts = await db.SceneBindingEntries.AsNoTracking().Where(x => ids.Contains(x.BindingId)).GroupBy(x => new { x.BindingId, x.Source })
            .Select(g => new { g.Key.BindingId, g.Key.Source, n = g.Count() }).ToListAsync(ct);
        return bindings.Select(b => new
        {
            id = b.Id, sceneModelVersionId = b.SceneModelVersionId, status = b.Status, createdUtc = b.CreatedUtc, activatedUtc = b.ActivatedUtc,
            entries = counts.Where(c => c.BindingId == b.Id).ToDictionary(c => c.Source, c => c.n),
            report = System.Text.Json.JsonDocument.Parse(b.ValidationReportJson).RootElement.Clone(), version = Versions.Token(b.RowVersion),
        });
    }

    public async Task<CommandOutcome> ValidateAsync(ActorContext actor, Guid equipmentId, ValidateBinding body, CancellationToken ct)
    {
        if (body.SceneModelVersionId is not { } versionId) throw EqProblemException.Validation("sceneModelVersionId", "Required.");
        await CheckModelAsync(equipmentId, versionId, ct);

        var nodes = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == versionId).ToDictionaryAsync(n => n.NodeKey, StringComparer.Ordinal, ct);
        var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == equipmentId && p.State == PositionStates.Active).ToListAsync(ct);
        var subInstances = await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == equipmentId && s.State == InstanceStates.Active).ToListAsync(ct);
        var subCodes = await db.SubMechanismDefinitions.AsNoTracking().ToDictionaryAsync(s => s.Id, s => s.Code, ct);
        var errors = new List<string>();
        var entries = new List<SceneBindingEntry>();
        var boundNodes = new HashSet<string>(StringComparer.Ordinal);
        var accounted = new HashSet<Guid>();
        var bindingId = Guid.CreateVersion7();

        void Bind(string nodeKey, Guid? positionId, Guid? subInstanceId, string source, string? note)
        {
            if (!boundNodes.Add(nodeKey)) { errors.Add($"B5: node {nodeKey} is bound more than once"); return; }
            entries.Add(new SceneBindingEntry { Id = Guid.CreateVersion7(), BindingId = bindingId, EquipmentId = equipmentId, NodeKey = nodeKey, PartPositionId = positionId, SubInstanceId = subInstanceId, Source = source, Note = note });
        }

        // Explicit Admin mappings first (renamed/split nodes).
        foreach (var (mapping, i) in (body.Mappings ?? []).Select((m, i) => (m, i)))
        {
            if (mapping.NodeKey is not { } key || !nodes.TryGetValue(key, out var node)) { errors.Add($"mappings[{i}]: unknown node"); continue; }
            var note = Domain.Common.Rules.CleanText(mapping.Note, 500, out _);
            if (mapping.PartPositionId is { } pid)
            {
                var p = positions.SingleOrDefault(x => x.Id == pid);
                // A forged position of another equipment is refused here and by the composite foreign key.
                if (p is null) { errors.Add($"mappings[{i}]: the position is not an active position of this equipment"); continue; }
                if (node.Kind != SceneNodeKinds.Position) { errors.Add($"B4: node {key} is not a position node"); continue; }
                if (node.SubCode != subCodes[(await SubDefIdAsync(p.SubInstanceId, ct))]) { errors.Add($"B4: node {key} classification {node.SubCode} differs from the position's sub mechanism"); continue; }
                if (!accounted.Add(p.Id)) { errors.Add($"B3: position {p.SemanticKey} is listed twice"); continue; }
                Bind(key, p.Id, null, BindingSources.AdminMapping, note);
            }
            else if (mapping.SubInstanceId is { } sid)
            {
                var s = subInstances.SingleOrDefault(x => x.Id == sid);
                if (s is null) { errors.Add($"mappings[{i}]: the sub mechanism instance is not an active instance of this equipment"); continue; }
                if (node.Kind != SceneNodeKinds.Hotspot || node.SubCode != subCodes[s.SubDefinitionId]) { errors.Add($"B4: node {key} is not a hotspot of that sub mechanism"); continue; }
                Bind(key, null, s.Id, BindingSources.AdminMapping, note);
            }
            else errors.Add($"mappings[{i}]: give a position or a sub mechanism instance");
        }
        foreach (var (nv, i) in (body.NoVisual ?? []).Select((m, i) => (m, i)))
        {
            var p = positions.SingleOrDefault(x => x.Id == nv.PartPositionId);
            if (p is null) { errors.Add($"noVisual[{i}]: the position is not an active position of this equipment"); continue; }
            var note = Domain.Common.Rules.CleanText(nv.Note, 500, out _);
            if (note is null) { errors.Add($"noVisual[{i}]: a note is required"); continue; }
            if (!accounted.Add(p.Id)) { errors.Add($"B3: position {p.SemanticKey} is listed twice"); continue; }
            entries.Add(new SceneBindingEntry { Id = Guid.CreateVersion7(), BindingId = bindingId, EquipmentId = equipmentId, PartPositionId = p.Id, Source = BindingSources.NoVisual, Note = note });
        }

        // Repair-U2ad: a request with no mappings and no noVisual (the Admin web button) carries over the reviewed decisions of the
        // equipment's current active binding (any scene version) and accounts for the QC / RTG workbook-list parts that have no model
        // part of their own. An explicit request gets no defaults.
        var previous = await db.EquipmentSceneBindings.AsNoTracking().SingleOrDefaultAsync(b => b.EquipmentId == equipmentId && b.Status == BindingStatuses.Active, ct);
        var previousEntries = previous is null ? [] : await db.SceneBindingEntries.AsNoTracking().Where(x => x.BindingId == previous.Id).ToListAsync(ct);
        var useDefaults = (body.Mappings is null || body.Mappings.Count == 0) && (body.NoVisual is null || body.NoVisual.Count == 0);
        var (carriedMappings, carriedNoVisual, workbookNoVisual, aliasMappings) = (0, 0, 0, 0);
        var carriedSkipped = new List<string>();
        var aliasSkipped = new List<string>();
        if (useDefaults)
        {
            var subDefinitionOf = await db.SubMechanismInstances.AsNoTracking().Where(s => s.EquipmentId == equipmentId).ToDictionaryAsync(s => s.Id, s => s.SubDefinitionId, ct);
            var activeById = positions.ToDictionary(p => p.Id);
            string? PositionSubCode(PartPosition p) => subDefinitionOf.TryGetValue(p.SubInstanceId, out var d) ? subCodes.GetValueOrDefault(d) : null;
            // An earlier Admin mapping or import remap (D-503) keeps its node and note when the same B4 / B5 checks pass on the target
            // version; one that fails is no error: it is listed in carriedSkipped (Repair-U2ad2 L1) and its position is accounted for
            // below or reported as today.
            foreach (var pe in previousEntries.Where(x => x.Source == BindingSources.AdminMapping && x.NodeKey is not null).OrderBy(x => x.NodeKey, StringComparer.Ordinal))
            {
                string? skip;
                if (!nodes.TryGetValue(pe.NodeKey!, out var node)) skip = "node not in the target version";
                else if (boundNodes.Contains(node.NodeKey)) skip = "node already bound";
                else if (pe.PartPositionId is { } pid)
                {
                    if (!activeById.TryGetValue(pid, out var p)) skip = "position no longer active";
                    else if (accounted.Contains(p.Id)) skip = "position already accounted for";
                    else if (node.Kind != SceneNodeKinds.Position) skip = "B4: not a position node";
                    else if (node.SubCode != PositionSubCode(p)) skip = $"B4: classification {node.SubCode} differs from the position's sub mechanism {PositionSubCode(p)}";
                    else
                    {
                        accounted.Add(p.Id);
                        Bind(node.NodeKey, p.Id, null, BindingSources.AdminMapping, pe.Note);
                        carriedMappings++;
                        continue;
                    }
                }
                else if (pe.SubInstanceId is { } sid && subInstances.SingleOrDefault(x => x.Id == sid) is { } s)
                {
                    if (node.Kind != SceneNodeKinds.Hotspot || node.SubCode != subCodes[s.SubDefinitionId]) skip = "B4: not a hotspot of that sub mechanism";
                    else
                    {
                        Bind(node.NodeKey, null, s.Id, BindingSources.AdminMapping, pe.Note);
                        carriedMappings++;
                        continue;
                    }
                }
                else skip = "sub mechanism instance no longer active";
                carriedSkipped.Add($"{pe.NodeKey} -> {skip}");
            }
            // A position the exact-key pass below binds keeps that proposal (a newer model part wins over an earlier noVisual note).
            bool ExactKeyBinds(PartPosition p) => nodes.TryGetValue(p.SemanticKey, out var node) && node.Kind == SceneNodeKinds.Position
                && !boundNodes.Contains(node.NodeKey) && node.SubCode == PositionSubCode(p);
            var previousNotes = previousEntries.Where(x => x.Source == BindingSources.NoVisual && x.PartPositionId is not null)
                .GroupBy(x => x.PartPositionId!.Value).ToDictionary(g => g.Key, g => g.First().Note);
            bool OwnKeyNamesPositionNode(PartPosition p) => nodes.TryGetValue(p.SemanticKey, out var own) && own.Kind == SceneNodeKinds.Position;
            // Repair-U2ae (U2-C64, D-544): a QC workbook-list row that the QC scene shows on an existing part (scene version 4, the
            // reviewed versions of assets/reference/qc-model-part-aliases.json) is bound there as an Admin mapping, found by its stored workbook link (Sub
            // Assembly path and component identity). Only when its own key names no position node, the node is a free position node of
            // its sub mechanism (B4 / B5) and no other active position owns the node's key; an Admin-written noVisual note is kept.
            var target = await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
                                where v.Id == versionId select new { s.Code, v.Version }).SingleAsync(ct);
            var aliases = Cict.EqMaintenance.Infrastructure.ReadModels.QcModelPartAliases.For(target.Code, target.Version);
            if (aliases.Count > 0)
            {
                var typeId = await db.Equipment.AsNoTracking().Where(e => e.Id == equipmentId).Select(e => e.EquipmentTypeId).SingleAsync(ct);
                var groups = await db.ComponentGroups.AsNoTracking().Where(g => g.EquipmentTypeId == typeId).ToDictionaryAsync(g => g.Id, ct);
                string? SubPath(Guid id) => groups.TryGetValue(id, out var sub) && sub.ParentId is { } a && groups.TryGetValue(a, out var assembly)
                    && assembly.ParentId is { } m && groups.TryGetValue(m, out var mechanism)
                    ? Cict.EqMaintenance.Infrastructure.ReadModels.ComponentHierarchy.PathKey(mechanism.Name, assembly.Name, sub.Name) : null;
                var byKey = positions.ToLookup(p => p.SemanticKey, StringComparer.Ordinal);
                foreach (var p in positions.Where(p => !accounted.Contains(p.Id) && p.ComponentWorkbookRow is not null && p.ComponentSubAssemblyId is not null
                             && p.ComponentIdentity is not null).OrderBy(p => p.ComponentWorkbookRow).ThenBy(p => p.SemanticKey, StringComparer.Ordinal))
                {
                    if (SubPath(p.ComponentSubAssemblyId!.Value) is not { } path || !aliases.TryGetValue((path, p.ComponentIdentity!), out var alias)) continue;
                    string? skip = null;
                    if (OwnKeyNamesPositionNode(p)) skip = "the part's own key names a position node";
                    else if (previousNotes.TryGetValue(p.Id, out var adminNote) && Domain.Common.Rules.CleanText(adminNote, 500, out _) is { } written
                        && written != WorkbookNoVisualNote) skip = "an Admin noVisual note is kept";
                    else if (!nodes.TryGetValue(alias.Node, out var node) || node.Kind != SceneNodeKinds.Position) skip = "not a position node of the target version";
                    else if (boundNodes.Contains(node.NodeKey)) skip = "node already bound";
                    else if (node.SubCode != PositionSubCode(p)) skip = $"B4: classification {node.SubCode} differs from the position's sub mechanism {PositionSubCode(p)}";
                    else if (byKey[node.NodeKey].Any(o => o.Id != p.Id && !accounted.Contains(o.Id))) skip = "an active position has the node's key";
                    if (skip is not null) { aliasSkipped.Add($"register row {p.ComponentWorkbookRow} -> {alias.Node}: {skip}"); continue; }
                    accounted.Add(p.Id);
                    Bind(alias.Node, p.Id, null, BindingSources.AdminMapping, alias.Note);
                    aliasMappings++;
                }
            }
            foreach (var p in positions.Where(p => !accounted.Contains(p.Id)).OrderBy(p => p.SemanticKey, StringComparer.Ordinal))
            {
                string? note;
                // Review-U2ad re-check (Low): a carried server default note is no Admin decision, so like M1 it never hides a B4 error
                // on the part's own key; an Admin-written note is kept as before.
                if (!ExactKeyBinds(p) && previousNotes.TryGetValue(p.Id, out var previousNote) && Domain.Common.Rules.CleanText(previousNote, 500, out _) is { } kept
                    && !(kept == WorkbookNoVisualNote && OwnKeyNamesPositionNode(p)))
                {
                    note = kept;
                    // Repair-U2ad2 N2: a carried default note still counts as a workbook default.
                    if (kept == WorkbookNoVisualNote) workbookNoVisual++; else carriedNoVisual++;
                }
                // The reliable workbook link: the stored register row number with its Sub Assembly (D-496, D-500). Repair-U2ad2 M1: a
                // part whose own key names a position node of the target version is left to the exact-key pass (B4 as before).
                else if (p.ComponentWorkbookRow is not null && p.ComponentSubAssemblyId is not null
                    && !OwnKeyNamesPositionNode(p)) { note = WorkbookNoVisualNote; workbookNoVisual++; }
                else continue;
                accounted.Add(p.Id);
                entries.Add(new SceneBindingEntry { Id = Guid.CreateVersion7(), BindingId = bindingId, EquipmentId = equipmentId, PartPositionId = p.Id, Source = BindingSources.NoVisual, Note = note });
            }
        }
        // B2: proposals by exact key equality only.
        var proposed = 0;
        foreach (var p in positions.Where(p => !accounted.Contains(p.Id)))
        {
            if (nodes.TryGetValue(p.SemanticKey, out var node) && node.Kind == SceneNodeKinds.Position && !boundNodes.Contains(p.SemanticKey))
            {
                var code = subCodes[subInstances.Single(s => s.Id == p.SubInstanceId).SubDefinitionId];
                if (node.SubCode != code) { errors.Add($"B4: node {p.SemanticKey} classification {node.SubCode} differs from the position's sub mechanism {code}"); continue; }
                Bind(p.SemanticKey, p.Id, null, BindingSources.ExactKey, null);
                accounted.Add(p.Id);
                proposed++;
            }
        }
        foreach (var node in nodes.Values.Where(n => n.Kind == SceneNodeKinds.Hotspot && !boundNodes.Contains(n.NodeKey)))
        {
            var s = subInstances.FirstOrDefault(x => subCodes[x.SubDefinitionId] == node.SubCode);
            if (s is not null) Bind(node.NodeKey, null, s.Id, BindingSources.ExactKey, null);
        }
        var unaccounted = positions.Where(p => !accounted.Contains(p.Id)).Select(p => p.SemanticKey).OrderBy(k => k, StringComparer.Ordinal).ToList();

        // B6: compare with the previous active binding.
        var orphans = new List<string>();
        var changed = new List<string>();
        if (previous is not null)
        {
            foreach (var pe in previousEntries.Where(x => x.PartPositionId != null && x.NodeKey != null))
            {
                var now = entries.SingleOrDefault(x => x.PartPositionId == pe.PartPositionId);
                if (!nodes.ContainsKey(pe.NodeKey!) && now?.NodeKey is null) orphans.Add(pe.NodeKey!);
                else if (now?.NodeKey is { } k && k != pe.NodeKey) changed.Add($"{pe.NodeKey} -> {k}");
                // Repair-U2ad2 L1: a default that leaves a previously shown position without a node is listed too.
                else if (useDefaults && now is not null && now.NodeKey is null) changed.Add($"{pe.NodeKey} -> (no visual)");
            }
        }
        var unboundNodes = nodes.Values.Where(n => n.Kind == SceneNodeKinds.Position && !boundNodes.Contains(n.NodeKey)).Count();
        var ok = errors.Count == 0 && unaccounted.Count == 0 && orphans.Count == 0;
        var report = new
        {
            ok, sceneModelVersionId = versionId, exactKeyProposals = proposed, adminMappings = entries.Count(x => x.Source == BindingSources.AdminMapping),
            noVisual = entries.Count(x => x.Source == BindingSources.NoVisual), hotspots = entries.Count(x => x.SubInstanceId != null),
            unaccountedPositions = unaccounted.Take(200), unaccountedCount = unaccounted.Count, orphans, changed, unboundPositionNodes = unboundNodes,
            errors = errors.Take(200), errorCount = errors.Count,
            // Repair-U2ad (additive): the defaults of a request without mappings and noVisual.
            defaultsApplied = useDefaults, defaultsFromBindingId = useDefaults ? previous?.Id : null, carriedMappings, carriedNoVisual, workbookNoVisual,
            carriedSkipped = carriedSkipped.Take(200), carriedSkippedCount = carriedSkipped.Count,
            // Repair-U2ae (additive): QC workbook-list rows bound to an existing model part through the alias list.
            aliasMappings, aliasSkipped = aliasSkipped.Take(200), aliasSkippedCount = aliasSkipped.Count,
        };
        var binding = new EquipmentSceneBinding
        {
            Id = bindingId, EquipmentId = equipmentId, SceneModelVersionId = versionId, Status = BindingStatuses.Draft, ValidationReportJson = Json.Serialize(report),
            CreatedUtc = clock.UtcNow, CreatedByProfileId = actor.By(),
        };
        db.EquipmentSceneBindings.Add(binding);
        await db.SaveChangesAsync(ct);
        db.SceneBindingEntries.AddRange(entries);
        AuditLog.Add(db, actor, clock.UtcNow, "scene.binding.validate", "EquipmentSceneBinding", binding.Id.ToString(), equipmentId, after: new { ok, proposed, unaccounted = unaccounted.Count, errors = errors.Count, defaults = useDefaults, carriedMappings, carriedNoVisual, workbookNoVisual, carriedSkipped = carriedSkipped.Count, aliasMappings });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, new { bindingId = binding.Id, version = Versions.Token(binding.RowVersion), report });
    }

    private async Task<Guid> SubDefIdAsync(Guid subInstanceId, CancellationToken ct) =>
        await db.SubMechanismInstances.Where(s => s.Id == subInstanceId).Select(s => s.SubDefinitionId).SingleAsync(ct);

    private async Task CheckModelAsync(Guid equipmentId, Guid versionId, CancellationToken ct)
    {
        var equipment = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(e => e.Id == equipmentId, ct)
            ?? throw EqProblemException.NotFound();
        var equipmentType = await db.EquipmentTypes.Where(t => t.Id == equipment.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        if (!SceneEquipmentTypes.Supports(equipmentType))
            throw EqProblemException.Unprocessable("scene_type_unavailable", "3D models are available for QC and RTG equipment.");
        var version = await (from v in db.SceneModelVersions
                             join s in db.SceneModels on v.SceneModelId equals s.Id
                             join m in db.EquipmentModels on s.EquipmentModelId equals m.Id
                             where v.Id == versionId
                             select new { v.Status, s.EquipmentModelId, m.EquipmentTypeId }).SingleOrDefaultAsync(ct)
            ?? throw EqProblemException.Validation("sceneModelVersionId", "Unknown scene version.");
        if (equipment.ModelAssociationState != ModelAssociationStates.Verified || equipment.EquipmentModelId != version.EquipmentModelId
            || equipment.EquipmentTypeId != version.EquipmentTypeId)
            throw EqProblemException.Unprocessable("model_not_verified", "The equipment has no verified association with this scene's model family.");
        if (version.Status is not (SceneVersionStatuses.Validated or SceneVersionStatuses.Active))
            throw EqProblemException.Unprocessable("scene_not_validated", "Only a validated scene version can be bound.");
    }

    public async Task<CommandOutcome> ActivateAsync(ActorContext actor, Guid equipmentId, ActivateBinding body, CancellationToken ct)
    {
        var binding = await db.EquipmentSceneBindings.SingleOrDefaultAsync(b => b.Id == body.BindingId, ct) ?? throw EqProblemException.NotFound();
        if (binding.EquipmentId != equipmentId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The binding belongs to another equipment item.");
        Versions.Check(db, binding, body.Version, b => b.RowVersion, () => new { id = binding.Id, status = binding.Status, version = Versions.Token(binding.RowVersion) });
        if (binding.Status != BindingStatuses.Draft) throw EqProblemException.Conflict("validation_failed", "Only a draft binding can be activated.");
        // Activation and association changes share the equipment lock in CommandRunner.
        await CheckModelAsync(equipmentId, binding.SceneModelVersionId, ct);
        using var report = System.Text.Json.JsonDocument.Parse(binding.ValidationReportJson);
        if (!report.RootElement.GetProperty("ok").GetBoolean())
            throw EqProblemException.Conflict("binding_orphans_unresolved", "Resolve every unaccounted position, orphaned node and error, then validate again.");
        // Positions may have changed since validation: every active position must still be accounted for.
        var active = await db.PartPositions.Where(p => p.EquipmentId == equipmentId && p.State == PositionStates.Active).Select(p => p.Id).ToListAsync(ct);
        var bound = (await db.SceneBindingEntries.Where(x => x.BindingId == binding.Id && x.PartPositionId != null).Select(x => x.PartPositionId!.Value).ToListAsync(ct)).ToHashSet();
        if (active.Any(id => !bound.Contains(id))) throw EqProblemException.Conflict("binding_orphans_unresolved", "Positions changed after validation; validate again.");
        var now = clock.UtcNow;
        var previous = await db.EquipmentSceneBindings.SingleOrDefaultAsync(b => b.EquipmentId == equipmentId && b.Status == BindingStatuses.Active, ct);
        if (previous is not null)
        {
            previous.Status = BindingStatuses.Superseded;
            await db.SaveChangesAsync(ct); // one active binding per equipment (filtered unique index)
        }
        binding.Status = BindingStatuses.Active; binding.ActivatedByProfileId = actor.By(); binding.ActivatedUtc = now;
        AuditLog.Add(db, actor, now, "scene.binding.activate", "EquipmentSceneBinding", binding.Id.ToString(), equipmentId, after: new { binding.SceneModelVersionId, superseded = previous?.Id });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, new { bindingId = binding.Id, status = binding.Status, superseded = previous?.Id });
    }
}
