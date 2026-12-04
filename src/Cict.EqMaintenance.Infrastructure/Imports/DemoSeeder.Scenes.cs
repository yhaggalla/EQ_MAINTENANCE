using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed partial class DemoSeeder
{
    private const string QcDemoSceneCode = "cict-j526a-sts-scene";
    // D-475 / D-513: new demo QC bindings use the newest QC scene version; equipment already bound to an earlier version keeps it.
    // Repair-U2ae (D-544): the newest is version 4. Its list.* parts belong to workbook-list parts that only the part workbook import
    // creates, so a new demo QC binding is made on version 3 (every position node has a template position) and moved to version 4
    // after the import with the Admin default binding (MoveNewQcBindingsAsync). An existing active binding (any version) is kept.
    private const int QcDemoSceneVersion = 4;
    private const int QcDemoInitialSceneVersion = 3;
    private readonly List<Guid> newQcBindings = [];

    private async Task PrepareSceneAssetsAsync(string root, string runBy, List<string> keys, CancellationToken ct)
    {
        var registrar = new SceneRegistrar(db, clock);
        var promoter = new SceneAssetPromoter(db, store, clock);
        var qcSources = Enumerable.Range(1, QcDemoSceneVersion).Select(version => $"artifacts/models/{QcDemoSceneCode}/{version}");
        foreach (var source in qcSources.Append(RtgModelReference.Directory))
        {
            var directory = Path.Combine(root, source);
            var manifestSha = Hashing.Sha256Hex(await File.ReadAllBytesAsync(Path.Combine(directory, "manifest.json"), ct));
            if (!await db.SceneModelVersions.AnyAsync(version => version.ManifestSha256 == manifestSha, ct))
            {
                var registration = await registrar.RegisterAsync(directory, source, runBy, ct);
                if (registration.Status != SceneVersionStatuses.Validated)
                    throw new ImportRefusedException($"Refused: {source} did not pass registration: {string.Join(", ", registration.Errors)}.");
            }
            await promoter.PromoteAsync(directory, source, runBy, ct, keys.Add);
        }
    }

    private async Task<IReadOnlyDictionary<string, int>> BindScenesAsync(Dictionary<string, Equipment> equipment, CancellationToken ct)
    {
        newQcBindings.Clear();
        var actor = Actors.System("demo-scene-seed");
        var fleet = new FleetAdmin(db, clock);
        var bindings = new SceneBindingAdmin(db, clock);
        var counts = new Dictionary<string, int>();
        foreach (var (type, sceneCode, versionNumber) in new[] { ("QC", QcDemoSceneCode, QcDemoInitialSceneVersion), ("RTG", RtgModelReference.SceneCode, 1) })
        {
            var scene = await (from v in db.SceneModelVersions
                               join s in db.SceneModels on v.SceneModelId equals s.Id
                               join m in db.EquipmentModels on s.EquipmentModelId equals m.Id
                               where s.Code == sceneCode && v.Version == versionNumber
                                   && (v.Status == SceneVersionStatuses.Validated || v.Status == SceneVersionStatuses.Active)
                               select new { VersionId = v.Id, Model = m }).SingleOrDefaultAsync(ct)
                ?? throw new ImportRefusedException($"Refused: the demo needs validated scene {sceneCode} version {versionNumber}.");
            var nodes = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == scene.VersionId).ToListAsync(ct);
            if (type == "RTG" && scene.Model.Status == ModelStatuses.Draft)
                await PrepareRtgTemplatesAsync(actor, fleet, scene.Model, scene.VersionId, nodes, ct);
            var positionKeys = nodes.Where(n => n.Kind == SceneNodeKinds.Position).Select(n => n.NodeKey).ToArray();
            var hotspotCodes = nodes.Where(n => n.Kind == SceneNodeKinds.Hotspot).Select(n => n.SubCode).Distinct().ToArray();
            var hotspotSubs = await db.SubMechanismDefinitions.Where(s => hotspotCodes.Contains(s.Code)).Select(s => s.Id).ToListAsync(ct);

            var assetIds = FixtureSeeder.Set.Where(f => f.Type == type).Select(f => equipment[f.Code].Id).ToList();
            foreach (var assetId in assetIds)
            {
                var asset = await db.Equipment.SingleAsync(e => e.Id == assetId, ct);
                if (asset.EquipmentModelId is null)
                    await fleet.SetModelAssociationAsync(actor, asset.Id, new ModelAssociation(Versions.Token(asset.RowVersion),
                        scene.Model.Id, "U1 development demo scene association"), ct);
                if (asset.EquipmentModelId != scene.Model.Id || asset.ModelAssociationState != ModelAssociationStates.Verified)
                    throw new ImportRefusedException($"Refused: {asset.Code} already has a different model association.");
                if (!await db.PartPositions.AnyAsync(p => p.EquipmentId == asset.Id && p.State == PositionStates.Active
                    && (p.PositionTemplateId != null || positionKeys.Contains(p.SemanticKey)), ct))
                {
                    await fleet.InstantiateAsync(actor, asset.Id, new Instantiation(scene.Model.TemplateRevision, []), ct);
                    var drafts = await (from p in db.PartPositions
                                        join template in db.PositionTemplates on p.PositionTemplateId equals template.Id
                                        where p.EquipmentId == asset.Id && p.State == PositionStates.Draft
                                            && template.EquipmentModelId == scene.Model.Id && template.Status == TemplateStatuses.Confirmed
                                        select p.Id).ToListAsync(ct);
                    await fleet.ConfirmPositionsAsync(actor, asset.Id, new ConfirmPositions(drafts), ct);
                }
                var currentSubs = await db.SubMechanismInstances.Where(s => s.EquipmentId == asset.Id).Select(s => s.SubDefinitionId).ToListAsync(ct);
                foreach (var missing in hotspotSubs.Except(currentSubs))
                    await fleet.AddMechanismInstanceAsync(actor, asset.Id, new AddMechanismInstance(missing, "Scene area marker classification"), ct);
                await BindSceneAsync(actor, bindings, asset, sceneCode, scene.VersionId, nodes, ct);
                // These workflows flush their writes. Keep the tracker small while the outer transaction preserves atomicity.
                db.ChangeTracker.Clear();
            }
            counts[type] = assetIds.Count;
        }
        return counts;
    }

    private async Task PrepareRtgTemplatesAsync(ActorContext actor, FleetAdmin fleet, EquipmentModel model, Guid versionId,
        List<SceneNode> nodes, CancellationToken ct)
    {
        await fleet.GenerateFromSceneAsync(actor, model.Id, new GenerateTemplates(versionId), ct);
        var classified = nodes.Select(n => n.SubCode).OfType<string>().Distinct().ToArray();
        var subIds = await db.SubMechanismDefinitions.Where(s => classified.Contains(s.Code) && s.IsActive && !s.IsReserved)
            .Select(s => s.Id).ToListAsync(ct);
        if (subIds.Count != classified.Length)
            throw new ImportRefusedException("Refused: an RTG scene classification is absent from the active approved catalogue.");
        var existing = await db.ModelApplicabilities.AsNoTracking().Where(a => a.EquipmentModelId == model.Id && !subIds.Contains(a.SubDefinitionId))
            .Select(a => new ApplicabilityEntryIn(a.SubDefinitionId, a.State, a.Note, a.SourceReference)).ToListAsync(ct);
        existing.AddRange(subIds.Select(id => new ApplicabilityEntryIn(id, ApplicabilityStates.Applicable,
            "Provisional RTG workbench manifest classification", "RTG workbench revision 2.8")));
        await fleet.ReplaceApplicabilityAsync(actor, model.Id, new ReplaceApplicability(Versions.Token(model.RowVersion), existing), ct);
        var drafts = await db.PositionTemplates.Where(t => t.EquipmentModelId == model.Id && t.Status == TemplateStatuses.Draft)
            .Select(t => t.Id).ToListAsync(ct);
        if (drafts.Count > 0) await fleet.ConfirmTemplatesAsync(actor, model.Id, new ConfirmTemplates(drafts), ct);
        await fleet.SetModelStatusAsync(actor, model.Id, ModelStatuses.Active, new VersionReason(Versions.Token(model.RowVersion),
            "Reviewed development position template for the draft RTG model"), ct);
    }

    private async Task BindSceneAsync(ActorContext actor, SceneBindingAdmin admin, Equipment equipment, string sceneCode, Guid versionId, List<SceneNode> nodes, CancellationToken ct)
    {
        var previous = await db.EquipmentSceneBindings.AsNoTracking().SingleOrDefaultAsync(b => b.EquipmentId == equipment.Id && b.Status == BindingStatuses.Active, ct);
        var keptVersion = false;
        if (previous is not null && previous.SceneModelVersionId != versionId)
        {
            keptVersion = true;
            var legacyQc = sceneCode == QcDemoSceneCode && await (
                from version in db.SceneModelVersions
                join model in db.SceneModels on version.SceneModelId equals model.Id
                where version.Id == previous.SceneModelVersionId && model.Code == QcDemoSceneCode && version.Version <= QcDemoSceneVersion
                select version.Id).AnyAsync(ct);
            if (!legacyQc) throw new ImportRefusedException($"Refused: {equipment.Code} already has a different active scene version.");
            versionId = previous.SceneModelVersionId;
            nodes = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == versionId).ToListAsync(ct);
        }
        var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == equipment.Id && p.State == PositionStates.Active)
            .Select(p => new { p.Id, p.SemanticKey }).ToListAsync(ct);
        var positionKeys = nodes.Where(n => n.Kind == SceneNodeKinds.Position).Select(n => n.NodeKey).ToHashSet(StringComparer.Ordinal);
        var positionIds = positions.Select(p => p.Id).ToHashSet();
        var oldEntries = previous is null ? [] : await db.SceneBindingEntries.AsNoTracking().Where(e => e.BindingId == previous.Id).ToListAsync(ct);
        var mappings = oldEntries.Where(e => e.Source == BindingSources.AdminMapping && (e.PartPositionId is null || positionIds.Contains(e.PartPositionId.Value)))
            .Select(e => new BindingMapping(e.NodeKey, e.PartPositionId, e.SubInstanceId, e.Note)).ToList();
        var mappedIds = mappings.Select(m => m.PartPositionId).OfType<Guid>().ToHashSet();
        var notes = oldEntries.Where(e => e.Source == BindingSources.NoVisual).ToDictionary(e => e.PartPositionId!.Value, e => e.Note);
        var recordsOnly = positions.Where(p => !mappedIds.Contains(p.Id) && !positionKeys.Contains(p.SemanticKey))
            .Select(p => new BindingNoVisual(p.Id, notes.GetValueOrDefault(p.Id) ?? "Development records-only position with no exact scene key")).ToList();
        if (previous is not null && oldEntries.Count(e => e.PartPositionId.HasValue) == positions.Count
            && oldEntries.Where(e => e.PartPositionId.HasValue).All(e => positionIds.Contains(e.PartPositionId!.Value))
            && oldEntries.Count(e => e.NodeKey is not null) == positionKeys.Count + nodes.Count(n => n.Kind == SceneNodeKinds.Hotspot))
            return;

        var validated = await admin.ValidateAsync(actor, equipment.Id, new ValidateBinding(versionId, mappings, recordsOnly), ct);
        var report = FromOutcome<JsonElement>(validated, "report");
        if (!report.GetProperty("ok").GetBoolean() || report.GetProperty("unboundPositionNodes").GetInt32() != 0
            || report.GetProperty("hotspots").GetInt32() != nodes.Count(n => n.Kind == SceneNodeKinds.Hotspot))
            throw new ImportRefusedException($"Refused: {equipment.Code} could not bind every scene position and hotspot: {report}.");
        await admin.ActivateAsync(actor, equipment.Id, new ActivateBinding(
            FromOutcome<Guid>(validated, "bindingId"), FromOutcome<string>(validated, "version")), ct);
        // Repair-U2ae: only a new binding on the initial version moves to version 4; a kept earlier binding stays where it is.
        if (sceneCode == QcDemoSceneCode && !keptVersion) newQcBindings.Add(equipment.Id);
    }

    /// <summary>
    /// Repair-U2ae (D-544): after the part workbook import, the QC bindings this run made on version 3 move to version 4 through the
    /// Admin default binding (a request without mappings and noVisual): the import's model-part remaps are carried, the workbook-list
    /// parts bind to their own list.* part or their alias part, and any rest is noVisual. The result must be ok; history is untouched.
    /// </summary>
    private async Task MoveNewQcBindingsAsync(CancellationToken ct)
    {
        if (newQcBindings.Count == 0) return;
        var actor = Actors.System("demo-scene-seed");
        var admin = new SceneBindingAdmin(db, clock);
        var target = await (from v in db.SceneModelVersions
                            join s in db.SceneModels on v.SceneModelId equals s.Id
                            where s.Code == QcDemoSceneCode && v.Version == QcDemoSceneVersion
                                && (v.Status == SceneVersionStatuses.Validated || v.Status == SceneVersionStatuses.Active)
                            select (Guid?)v.Id).SingleOrDefaultAsync(ct)
            ?? throw new ImportRefusedException($"Refused: the demo needs validated scene {QcDemoSceneCode} version {QcDemoSceneVersion}.");
        foreach (var equipmentId in newQcBindings.Distinct().ToList())
        {
            var validated = await admin.ValidateAsync(actor, equipmentId, new ValidateBinding(target, null, null), ct);
            var report = FromOutcome<JsonElement>(validated, "report");
            if (!report.GetProperty("ok").GetBoolean())
                throw new ImportRefusedException($"Refused: QC {equipmentId} could not move to scene version {QcDemoSceneVersion}: {report}.");
            await admin.ActivateAsync(actor, equipmentId, new ActivateBinding(
                FromOutcome<Guid>(validated, "bindingId"), FromOutcome<string>(validated, "version")), ct);
            db.ChangeTracker.Clear();
        }
        newQcBindings.Clear();
    }
}
