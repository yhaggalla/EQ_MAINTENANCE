using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Files;

public sealed record SceneAssetItem(string Role, string FileName, string Sha256, long Bytes, Guid DocumentId, string Outcome);
public sealed record ScenePromotionReport(Guid BatchId, Guid VersionId, string ModelCode, int Version, string Outcome, IReadOnlyList<SceneAssetItem> Items);

/// <summary>
/// AdminCli <c>promote-scene-assets</c> (P10, DATA_CONTRACT s10, FILE01/FILE04, D-333). Copies the GLB and manifest of an already
/// registered scene version into protected storage as <c>modelAsset</c> documents. The files must have exactly the checksums the
/// registration recorded, so a promoted asset can never differ from the validated manifest; nothing is served from a static root.
/// Content-addressed: a repeat run is a no-op. The source folder is only read.
/// </summary>
public sealed class SceneAssetPromoter(EqDbContext db, IFileStore store, IClock clock)
{
    public const string GlbContentType = "model/gltf-binary";
    public const string ManifestContentType = "application/json";

    public async Task<ScenePromotionReport> PromoteAsync(string versionDirectory, string sourcePathForRecord, string runBy, CancellationToken ct,
        Action<string>? trackNewFile = null)
    {
        var started = clock.UtcNow;
        var manifestBytes = await File.ReadAllBytesAsync(Path.Combine(versionDirectory, "manifest.json"), ct);
        var manifestSha = Hashing.Sha256Hex(manifestBytes);
        using var doc = JsonDocument.Parse(manifestBytes);
        var assetFile = Path.GetFileName(doc.RootElement.GetProperty("asset").GetProperty("file").GetString()!);
        var version = await (from v in db.SceneModelVersions.AsNoTracking()
                             join s in db.SceneModels.AsNoTracking() on v.SceneModelId equals s.Id
                             where v.ManifestSha256 == manifestSha
                             select new { v, s }).SingleOrDefaultAsync(ct)
            ?? throw new ImportRefusedException("Refused: this manifest is not a registered scene version (run register-scene-version first; versions are immutable).");
        if (version.v.Status is not (SceneVersionStatuses.Validated or SceneVersionStatuses.Active))
            throw new ImportRefusedException("Refused: only a validated scene version can be promoted.");
        var glbBytes = await File.ReadAllBytesAsync(Path.Combine(versionDirectory, assetFile), ct);
        var glbSha = Hashing.Sha256Hex(glbBytes);
        if (!string.Equals(glbSha, version.v.AssetSha256, StringComparison.Ordinal) || glbBytes.LongLength != version.v.AssetBytes)
            throw new ImportRefusedException("Refused: the GLB differs from the checksum recorded at registration.");

        var files = new[]
        {
            (Role: "asset", Name: $"{version.s.Code}-v{version.v.Version}.glb", Bytes: glbBytes, Sha: glbSha, Type: GlbContentType),
            (Role: "manifest", Name: $"{version.s.Code}-v{version.v.Version}.manifest.json", Bytes: manifestBytes, Sha: manifestSha, Type: ManifestContentType),
        };
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
            if (tx is not null) db.ChangeTracker.Clear();
            await Fac.FacData.AppLockAsync(db, FixtureSeeder.SeedLock, ct);
            foreach (var file in files)
            {
                var key = ProtectedFiles.SourceKey(file.Sha);
                if (await store.ExistsAsync(key, ct)) continue;
                await using var content = new MemoryStream(file.Bytes, writable: false);
                await store.WriteAsync(key, content, ct);
                trackNewFile?.Invoke(key);
            }
            var now = clock.UtcNow;
            // The batch kind is the scene registration kind (no schema change, D-333); the source name says what ran.
            var batch = new ReferenceImportBatch
            {
                Id = Guid.CreateVersion7(), Kind = "sceneVersion", SourceName = "promote-scene-assets " + sourcePathForRecord, SourceSha256 = manifestSha,
                StartedUtc = started, RunBy = runBy, ReportJson = "{}", Outcome = "noChange",
            };
            db.ReferenceImportBatches.Add(batch);
            await db.SaveChangesAsync(ct);
            var items = new List<SceneAssetItem>();
            foreach (var f in files)
            {
                var existing = await db.Documents.SingleOrDefaultAsync(d => d.Kind == DocumentKinds.ModelAsset && d.Sha256 == f.Sha, ct);
                if (existing is not null) { items.Add(new(f.Role, existing.OriginalFileName, f.Sha, f.Bytes.LongLength, existing.Id, "unchanged")); continue; }
                var d = new Document
                {
                    Id = Guid.CreateVersion7(), Kind = DocumentKinds.ModelAsset, OriginalFileName = f.Name, StorageKey = ProtectedFiles.SourceKey(f.Sha),
                    ContentType = f.Type, ByteLength = f.Bytes.LongLength, Sha256 = f.Sha, Title = $"{version.s.Code} version {version.v.Version} {f.Role}",
                    SourceRelativePath = Rel(sourcePathForRecord, f.Role == "asset" ? assetFile : "manifest.json"),
                    State = DocumentStates.Active, ImportBatchId = batch.Id, CreatedUtc = now,
                };
                db.Documents.Add(d);
                AuditLog.Add(db, null, now, "scene.asset.promote", "Document", d.Id.ToString(), after: new { role = f.Role, versionId = version.v.Id, d.Sha256, d.ByteLength });
                items.Add(new(f.Role, d.OriginalFileName, f.Sha, f.Bytes.LongLength, d.Id, "created"));
            }
            var outcome = items.Any(i => i.Outcome == "created") ? "applied" : "noChange";
            var report = new ScenePromotionReport(batch.Id, version.v.Id, version.s.Code, version.v.Version, outcome, items);
            batch.Outcome = outcome; batch.CompletedUtc = clock.UtcNow; batch.ReportJson = Json.Serialize(report);
            await db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);
            return report;
        });
    }

    private static string Rel(string folder, string file) { var r = folder.TrimEnd('/') + "/" + file; return r.Length <= 400 ? r : r[..400]; }
}

/// <summary>
/// Viewer reads for equipment scenes (API_CONTRACT s4.11, DATA_CONTRACT s10.5-s10.9). The binding payload carries only node key ->
/// equipment-specific position / sub-instance IDs; it never maps a mesh name, runtime UUID or instance index to an identity.
/// Asset and manifest bytes come from protected storage after the normal feature policy; they are checked against the checksums
/// recorded at registration before they are returned.
/// </summary>
public sealed class SceneRead(EqDbContext db, ProtectedFiles files)
{
    public const string ApiPrefix = "/eq-maintenance/api/v1";

    public async Task<object> EquipmentSceneAsync(Guid equipmentId, CancellationToken ct)
    {
        var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == equipmentId, ct) ?? throw EqProblemException.NotFound("Unknown equipment.");
        var type = await db.EquipmentTypes.AsNoTracking().Where(t => t.Id == e.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
        object Unavailable(string reason, string message) => new { equipmentId, available = false, reason, message };
        if (!SceneEquipmentTypes.Supports(type)) return Unavailable("notAvailableStage1", "Stage 1: 3D is unavailable for this equipment type. Records, jobs and sources remain available.");
        if (e.ModelAssociationState != ModelAssociationStates.Verified || e.EquipmentModelId is null) return Unavailable("noVerifiedModel", "No verified model association. Equipment records remain available.");
        var binding = await db.EquipmentSceneBindings.AsNoTracking().SingleOrDefaultAsync(b => b.EquipmentId == equipmentId && b.Status == BindingStatuses.Active, ct);
        if (binding is null) return Unavailable("noActiveBinding", "No active model binding for this equipment. Equipment records remain available.");
        var version = await (from v in db.SceneModelVersions.AsNoTracking()
                             join s in db.SceneModels.AsNoTracking() on v.SceneModelId equals s.Id
                             join m in db.EquipmentModels.AsNoTracking() on s.EquipmentModelId equals m.Id
                             where v.Id == binding.SceneModelVersionId
                             select new { v, s, m.EquipmentTypeId }).SingleAsync(ct);
        if (version.s.EquipmentModelId != e.EquipmentModelId || version.EquipmentTypeId != e.EquipmentTypeId)
            return Unavailable("modelMismatch", "The active binding belongs to another model family. Admin must bind a version of the verified model.");
        if (version.v.Status is not (SceneVersionStatuses.Validated or SceneVersionStatuses.Active))
            return Unavailable("sceneNotValidated", "The bound model version is unavailable. Equipment records remain available.");
        var entries = await db.SceneBindingEntries.AsNoTracking().Where(x => x.BindingId == binding.Id).ToListAsync(ct);
        var active = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == equipmentId && p.State == PositionStates.Active).Select(p => p.Id).ToListAsync(ct);
        var accounted = entries.Where(x => x.PartPositionId != null).Select(x => x.PartPositionId!.Value).ToHashSet();
        var activeSet = active.ToHashSet();
        var newer = await db.SceneModelVersions.AsNoTracking()
            .Where(v => v.SceneModelId == version.s.Id && v.Version > version.v.Version && (v.Status == SceneVersionStatuses.Validated || v.Status == SceneVersionStatuses.Active))
            .OrderByDescending(v => v.Version).Select(v => new { id = v.Id, version = v.Version }).FirstOrDefaultAsync(ct);
        var promoted = await db.Documents.AsNoTracking().Where(d => d.Kind == DocumentKinds.ModelAsset && d.State == DocumentStates.Active && (d.Sha256 == version.v.AssetSha256 || d.Sha256 == version.v.ManifestSha256)).Select(d => d.Sha256).ToListAsync(ct);
        var url = $"{ApiPrefix}/scene-model-versions/{version.v.Id}";
        return new
        {
            equipmentId, available = true, bindingId = binding.Id, bindingActivatedUtc = binding.ActivatedUtc,
            sceneModelVersionId = version.v.Id, modelCode = version.s.Code, version = version.v.Version, revision = version.v.ManifestRevision, versionStatus = version.v.Status,
            assetUrl = url + "/asset", manifestUrl = url + "/manifest", assetSha256 = version.v.AssetSha256, assetBytes = version.v.AssetBytes, manifestSha256 = version.v.ManifestSha256,
            entries = entries.Where(x => x.NodeKey != null).OrderBy(x => x.NodeKey, StringComparer.Ordinal)
                .Select(x => new { nodeKey = x.NodeKey, partPositionId = x.PartPositionId, subInstanceId = x.SubInstanceId, source = x.Source }),
            noVisualPositionIds = entries.Where(x => x.Source == BindingSources.NoVisual && x.PartPositionId != null).Select(x => x.PartPositionId),
            // Reported, never repaired here (VIS05): positions added after activation and bound positions that are no longer active.
            issues = new
            {
                assetsPromoted = version.v.AssetSha256 is not null && promoted.Contains(version.v.AssetSha256) && promoted.Contains(version.v.ManifestSha256),
                unboundActivePositionIds = active.Where(id => !accounted.Contains(id)).ToList(),
                inactiveBoundPositionIds = accounted.Where(id => !activeSet.Contains(id)).ToList(),
                newerVersion = newer,
            },
        };
    }

    /// <summary>Opens the GLB or manifest of a registered, validated version; 404 when unknown, draft or not promoted.</summary>
    public async Task<(Document Document, byte[] Content)> OpenAsync(Guid versionId, string role, CancellationToken ct)
    {
        var v = await db.SceneModelVersions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == versionId, ct) ?? throw EqProblemException.NotFound("Unknown scene version.");
        if (v.Status is not (SceneVersionStatuses.Validated or SceneVersionStatuses.Active)) throw EqProblemException.NotFound("Unknown scene version.");
        var sha = role == "asset" ? v.AssetSha256 : v.ManifestSha256;
        var d = sha is null ? null : await db.Documents.AsNoTracking().SingleOrDefaultAsync(x => x.Kind == DocumentKinds.ModelAsset && x.Sha256 == sha && x.State == DocumentStates.Active, ct);
        if (d is null) throw Unavailable();
        await using var s = await files.OpenAsync(d.StorageKey, ct) ?? throw Unavailable();
        using var ms = new MemoryStream((int)Math.Min(d.ByteLength, 64L * 1024 * 1024));
        await s.CopyToAsync(ms, ct);
        var bytes = ms.ToArray();
        // FILE05: a replaced or damaged stored file is unavailable, never served under the registered checksum.
        if (!string.Equals(Hashing.Sha256Hex(bytes), sha, StringComparison.Ordinal)) throw Unavailable();
        return (d, bytes);
    }

    public async Task<string?> ShaAsync(Guid versionId, string role, CancellationToken ct) =>
        await db.SceneModelVersions.AsNoTracking().Where(x => x.Id == versionId && (x.Status == SceneVersionStatuses.Validated || x.Status == SceneVersionStatuses.Active))
            .Select(x => role == "asset" ? x.AssetSha256 : x.ManifestSha256).SingleOrDefaultAsync(ct);

    private static EqProblemException Unavailable() =>
        new(404, "file_unavailable", "The model file is not available in protected storage. Ask the EQ & FAC Asset Management Admin to promote the registered scene assets; records remain available.");
}
