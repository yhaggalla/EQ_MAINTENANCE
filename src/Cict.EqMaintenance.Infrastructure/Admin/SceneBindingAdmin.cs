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
/// </summary>
public sealed class SceneBindingAdmin(EqDbContext db, IClock clock)
{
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
        var noVisualNotes = new Dictionary<Guid, string?>();
        foreach (var (nv, i) in (body.NoVisual ?? []).Select((m, i) => (m, i)))
        {
            var p = positions.SingleOrDefault(x => x.Id == nv.PartPositionId);
            if (p is null) { errors.Add($"noVisual[{i}]: the position is not an active position of this equipment"); continue; }
            var note = Domain.Common.Rules.CleanText(nv.Note, 500, out _);
            if (note is null) { errors.Add($"noVisual[{i}]: a note is required"); continue; }
            if (!accounted.Add(p.Id)) { errors.Add($"B3: position {p.SemanticKey} is listed twice"); continue; }
            entries.Add(new SceneBindingEntry { Id = Guid.CreateVersion7(), BindingId = bindingId, EquipmentId = equipmentId, PartPositionId = p.Id, Source = BindingSources.NoVisual, Note = note });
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
        var previous = await db.EquipmentSceneBindings.AsNoTracking().SingleOrDefaultAsync(b => b.EquipmentId == equipmentId && b.Status == BindingStatuses.Active, ct);
        var orphans = new List<string>();
        var changed = new List<string>();
        if (previous is not null)
        {
            var prevEntries = await db.SceneBindingEntries.AsNoTracking().Where(x => x.BindingId == previous.Id && x.PartPositionId != null && x.NodeKey != null).ToListAsync(ct);
            foreach (var pe in prevEntries)
            {
                var now = entries.SingleOrDefault(x => x.PartPositionId == pe.PartPositionId);
                if (!nodes.ContainsKey(pe.NodeKey!) && now?.NodeKey is null) orphans.Add(pe.NodeKey!);
                else if (now?.NodeKey is { } k && k != pe.NodeKey) changed.Add($"{pe.NodeKey} -> {k}");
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
        };
        var binding = new EquipmentSceneBinding
        {
            Id = bindingId, EquipmentId = equipmentId, SceneModelVersionId = versionId, Status = BindingStatuses.Draft, ValidationReportJson = Json.Serialize(report),
            CreatedUtc = clock.UtcNow, CreatedByProfileId = actor.By(),
        };
        db.EquipmentSceneBindings.Add(binding);
        await db.SaveChangesAsync(ct);
        db.SceneBindingEntries.AddRange(entries);
        AuditLog.Add(db, actor, clock.UtcNow, "scene.binding.validate", "EquipmentSceneBinding", binding.Id.ToString(), equipmentId, after: new { ok, proposed, unaccounted = unaccounted.Count, errors = errors.Count });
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
