using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record SceneRegistrationReport(Guid BatchId, Guid? VersionId, string Outcome, string Status, int Nodes, IReadOnlyDictionary<string, int> NodeKinds,
    IReadOnlyList<string> Errors, IReadOnlyList<string> Warnings, string ManifestSha256);

/// <summary>
/// AdminCli <c>register-scene-version</c> (DATA_CONTRACT s10.4, VIS09). Reads a generated version folder (manifest.json + GLB),
/// checks the manifest against the GLB and the catalogue and stores the version with its nodes. A version is immutable: the same
/// manifest again is a no-op, a different manifest for an existing version number is refused. The version becomes
/// <c>validated</c> only when every check passes; otherwise it stays <c>draft</c> with the report. The GLB itself is promoted to
/// protected storage by P10; P06 records its checksum and size only.
/// </summary>
public sealed class SceneRegistrar(EqDbContext db, IClock clock)
{
    public async Task<SceneRegistrationReport> RegisterAsync(string versionDirectory, string sourcePathForRecord, string runBy, CancellationToken ct)
    {
        var started = clock.UtcNow;
        var manifestBytes = await File.ReadAllBytesAsync(Path.Combine(versionDirectory, "manifest.json"), ct);
        var manifestSha = Hashing.Sha256Hex(manifestBytes);
        using var doc = JsonDocument.Parse(manifestBytes);
        var m = doc.RootElement;
        var errors = new List<string>();
        var warnings = new List<string>();

        if (m.GetProperty("schemaVersion").GetInt32() != 1) errors.Add("schemaVersion must be 1");
        if (m.GetProperty("units").GetString() != "m") errors.Add("units must be m");
        var modelCode = m.GetProperty("modelCode").GetString()!;
        var familyCode = m.GetProperty("equipmentModelCode").GetString()!;
        var versionNumber = m.GetProperty("version").GetInt32();
        int? revision = m.TryGetProperty("revision", out var rv) && rv.ValueKind == JsonValueKind.Number ? rv.GetInt32() : null;
        var workbenchRtg = familyCode == RtgModelReference.FamilyCode && modelCode == RtgModelReference.SceneCode && versionNumber == 1;
        var rtgSheet = workbenchRtg ? await RtgModelReference.ReadAsync(versionDirectory, manifestBytes, ct) : null;

        // Asset checksum and size.
        var asset = m.GetProperty("asset");
        var assetFile = asset.GetProperty("file").GetString()!;
        string? assetSha = null; long? assetBytes = null; int? triangles = asset.TryGetProperty("triangles", out var tr) ? tr.GetInt32() : null;
        HashSet<string> glbNames = new(StringComparer.Ordinal);
        Dictionary<string, int> glbNameCounts = new(StringComparer.Ordinal);
        List<string> glbKeyed = [];
        var assetPath = Path.Combine(versionDirectory, Path.GetFileName(assetFile));
        if (!File.Exists(assetPath)) errors.Add("asset file is missing");
        else
        {
            var glb = await File.ReadAllBytesAsync(assetPath, ct);
            assetSha = Hashing.Sha256Hex(glb);
            assetBytes = glb.LongLength;
            if (!string.Equals(assetSha, asset.GetProperty("sha256").GetString(), StringComparison.OrdinalIgnoreCase)) errors.Add("asset sha256 does not match the manifest");
            if (glb.LongLength != asset.GetProperty("bytes").GetInt64()) errors.Add("asset byte length does not match the manifest");
            try { ReadGlb(glb, glbNameCounts, glbKeyed, errors); }
            catch (Exception ex) when (ex is JsonException or ArgumentException or InvalidDataException) { errors.Add("asset is not a readable GLB"); }
            glbNames = [.. glbNameCounts.Keys];
        }

        // Nodes: keys, parents, kinds, classification.
        var catalogue = await db.SubMechanismDefinitions.AsNoTracking().Include(s => s.Main).ToDictionaryAsync(s => s.Code, StringComparer.Ordinal, ct);
        var nodes = new List<SceneNode>();
        var keys = new HashSet<string>(StringComparer.Ordinal);
        var parents = new Dictionary<string, string?>(StringComparer.Ordinal);
        var order = 0;
        foreach (var n in m.GetProperty("nodes").EnumerateArray())
        {
            var key = n.GetProperty("key").GetString()!;
            var kind = n.GetProperty("kind").GetString()!;
            if (!keys.Add(key)) errors.Add($"duplicate node key {key}");
            if (!Rules.IsSemanticKey(key)) errors.Add($"key {key} does not follow the semantic key grammar");
            if (kind == SceneNodeKinds.Container != Rules.IsContainerKey(key)) errors.Add($"node {key}: only containers use the container. prefix");
            var parent = n.TryGetProperty("parentKey", out var pk) && pk.ValueKind == JsonValueKind.String ? pk.GetString() : null;
            parents[key] = parent;
            string? main = null, sub = null;
            if (n.TryGetProperty("classification", out var cls) && cls.ValueKind == JsonValueKind.Object)
            {
                main = cls.GetProperty("main").GetString();
                sub = cls.GetProperty("sub").GetString();
            }
            switch (kind)
            {
                case SceneNodeKinds.Position or SceneNodeKinds.Hotspot:
                    if (sub is null || main is null || !catalogue.TryGetValue(sub, out var def) || def.Main!.Code != main
                        || !def.IsActive || def.IsReserved || !def.Main.IsActive)
                        errors.Add($"node {key}: classification {main}/{sub} is not an active sub definition under that main code");
                    break;
                case SceneNodeKinds.Container or SceneNodeKinds.Decorative:
                    if (main is not null || sub is not null) errors.Add($"node {key}: {kind} nodes carry no classification");
                    break;
                default:
                    errors.Add($"node {key}: unknown kind {kind}");
                    break;
            }
            var names = n.TryGetProperty("gltfNodeNames", out var gn) && gn.ValueKind == JsonValueKind.Array ? gn.EnumerateArray().Select(x => x.GetString()!).ToList() : [];
            foreach (var name in names)
                if (glbNameCounts.Count > 0 && glbNameCounts.GetValueOrDefault(name) != 1) errors.Add($"node {key}: glTF node {name} must exist exactly once in the GLB");
            var bounds = n.TryGetProperty("bounds", out var bd) && bd.ValueKind == JsonValueKind.Object ? bd : default;
            if (kind == SceneNodeKinds.Position && !BoundsOk(bounds)) errors.Add($"node {key}: position bounds must be finite and non-empty");
            if (kind == SceneNodeKinds.Hotspot && !(n.TryGetProperty("hotspot", out var hs) && hs.ValueKind == JsonValueKind.Object)) errors.Add($"node {key}: hotspot nodes need a point and radius");
            nodes.Add(new SceneNode
            {
                NodeKey = key, Kind = kind, MainCode = main, SubCode = sub, ParentNodeKey = parent,
                Label = Truncate(n.GetProperty("label").GetString() ?? key, 200),
                Pickable = n.TryGetProperty("pickable", out var pick) && pick.ValueKind == JsonValueKind.True,
                PickPriority = n.TryGetProperty("pickPriority", out var pp) && pp.ValueKind == JsonValueKind.Number ? pp.GetInt32() : null,
                PositionKind = OptString(n, "positionKind"), Uom = OptString(n, "uom"), Category = OptString(n, "category"),
                ModesJson = n.TryGetProperty("modes", out var modes) ? Truncate(modes.GetRawText(), 200) : null,
                ProvenanceJson = n.TryGetProperty("provenance", out var prov) ? prov.GetRawText() : null,
                BoundsJson = bounds.ValueKind == JsonValueKind.Object ? Truncate(bounds.GetRawText(), 400) : null,
                SortOrder = ++order,
            });
        }
        foreach (var (key, parent) in parents)
        {
            if (parent is null) continue;
            if (!keys.Contains(parent)) { errors.Add($"node {key}: parent {parent} does not exist"); continue; }
            var seen = new HashSet<string>(StringComparer.Ordinal) { key };
            for (var p = parent; p is not null; p = parents.GetValueOrDefault(p))
                if (!seen.Add(p)) { errors.Add($"node {key}: parent chain has a cycle"); break; }
        }
        foreach (var k in glbKeyed.Where(k => !keys.Contains(k))) errors.Add($"GLB node key {k} is not in the manifest");
        if (m.TryGetProperty("instanceMaps", out var maps))
        {
            var covered = new HashSet<string>(StringComparer.Ordinal);
            foreach (var map in maps.EnumerateArray())
            {
                var carrier = map.GetProperty("gltfNodeName").GetString()!;
                if (glbNameCounts.Count > 0 && glbNameCounts.GetValueOrDefault(carrier) != 1) errors.Add($"instance map carrier {carrier} must exist exactly once in the GLB");
                foreach (var ik in map.GetProperty("instanceKeys").EnumerateArray().Select(x => x.GetString()!))
                {
                    if (!keys.Contains(ik)) errors.Add($"instance map key {ik} is not a manifest node");
                    if (!covered.Add(ik)) errors.Add($"instance key {ik} is mapped more than once");
                }
            }
        }
        var bboxText = m.TryGetProperty("bounds", out var mb) ? mb.GetRawText() : null;
        if (!m.TryGetProperty("bounds", out var overall) || !BoundsOk(overall)) errors.Add("overall bounds are missing or not finite");
        var height = BoundsOk(overall) ? overall.GetProperty("max")[1].GetDouble() - overall.GetProperty("min")[1].GetDouble() : (double?)null;
        if (m.TryGetProperty("status", out var st) && st.GetString() == "draft")
            warnings.Add(workbenchRtg ? "RTG workbench revision 2.8: provisional geometry" : "the manifest declares itself a draft (P03 prototype revised in the U1 repair)");

        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = db.Database.CurrentTransaction is null ? await db.Database.BeginTransactionAsync(ct) : null;
            if (tx is not null) db.ChangeTracker.Clear();
            var now = clock.UtcNow;
            if (workbenchRtg) await Fac.FacData.AppLockAsync(db, FixtureSeeder.SeedLock, ct);
            var family = await db.EquipmentModels.SingleOrDefaultAsync(x => x.Code == familyCode, ct);
            if (family is null && workbenchRtg)
            {
                var typeId = await db.EquipmentTypes.Where(t => t.Code == "RTG" && t.IsActive).Select(t => (Guid?)t.Id).SingleOrDefaultAsync(ct)
                    ?? throw new ImportRefusedException("Refused: import the active RTG equipment type first.");
                await new FleetAdmin(db, clock).CreateModelAsync(Actors.System("scene-register"), new CreateEquipmentModel(
                    familyCode, "ZPMC ZP12-1874 RTG (draft)", typeId, "Workbench revision 2.8. Geometry and specifications are provisional reference data."), ct);
                family = await db.EquipmentModels.SingleAsync(x => x.Code == familyCode, ct);
            }
            if (family is null) throw new ImportRefusedException($"Refused: equipment model {familyCode} does not exist (run import-parameters first).");
            var type = await db.EquipmentTypes.Where(t => t.Id == family.EquipmentTypeId).Select(t => t.Code).SingleAsync(ct);
            if (!SceneEquipmentTypes.Supports(type) || (workbenchRtg && type != "RTG") || (familyCode == ReferenceImporter.FamilyCode && type != "QC"))
                throw new ImportRefusedException("Refused: the scene model's equipment type does not match a supported family.");
            var sceneModel = await db.SceneModels.SingleOrDefaultAsync(x => x.Code == modelCode, ct);
            if (sceneModel is null)
            {
                sceneModel = new SceneModel { Id = Guid.CreateVersion7(), Code = modelCode, EquipmentModelId = family.Id, Name = familyCode + " scene" };
                db.SceneModels.Add(sceneModel);
            }
            else if (sceneModel.EquipmentModelId != family.Id) throw new ImportRefusedException("Refused: the scene model belongs to another equipment model.");

            var existing = await db.SceneModelVersions.SingleOrDefaultAsync(v => v.SceneModelId == sceneModel.Id && v.Version == versionNumber, ct);
            var kinds = nodes.GroupBy(n => n.Kind).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
            ReferenceImportBatch batch;
            SceneRegistrationReport report;
            if (existing is not null)
            {
                if (!string.Equals(existing.ManifestSha256, manifestSha, StringComparison.Ordinal))
                    throw new ImportRefusedException($"Refused: version {versionNumber} of {modelCode} is already registered with another manifest; versions are immutable.");
                batch = NewBatch(started, runBy, manifestSha, "noChange", sourcePathForRecord);
                report = new SceneRegistrationReport(batch.Id, existing.Id, "noChange", existing.Status, nodes.Count, kinds, [], [], manifestSha);
            }
            else
            {
                // Keep QC's original height guards. RTG has its own envelope and home-position geometry.
                if (type == "QC" && height is { } qcHeight)
                {
                    if (qcHeight is < 40 or > 150) errors.Add($"overall height {qcHeight:0.0} m is implausible for the declared family");
                    if (Math.Abs(qcHeight - 63) < 0.01) errors.Add("overall height equals the 63 m total lift height");
                }
                if (workbenchRtg && (height is not (>= 29 and <= 32) || kinds.GetValueOrDefault("position") != 291
                    || kinds.GetValueOrDefault("hotspot") != 9 || kinds.GetValueOrDefault("container") != 15))
                    errors.Add("RTG revision 2.8 must have its source-qualified envelope, 291 positions, 9 area markers and 15 containers");
                var status = errors.Count == 0 ? SceneVersionStatuses.Validated : SceneVersionStatuses.Draft;
                var version = new SceneModelVersion
                {
                    Id = Guid.CreateVersion7(), SceneModelId = sceneModel.Id, Version = versionNumber, ManifestRevision = revision, Status = status,
                    ManifestSha256 = manifestSha, AssetSha256 = assetSha, AssetBytes = assetBytes,
                    GeneratorJson = m.TryGetProperty("generator", out var gen) ? Truncate(gen.GetRawText(), 2000) : null,
                    Units = "m", BoundsJson = bboxText is null ? null : Truncate(bboxText, 400), TriangleCount = triangles,
                    ValidationReportJson = Json.Serialize(new { errors, warnings, nodeKinds = kinds, glbNamedNodes = glbNames.Count }),
                    SourcePath = sourcePathForRecord, RegisteredUtc = now, ValidatedUtc = status == SceneVersionStatuses.Validated ? now : null,
                };
                db.SceneModelVersions.Add(version);
                foreach (var node in nodes) node.SceneModelVersionId = version.Id;
                db.SceneNodes.AddRange(nodes);
                batch = NewBatch(started, runBy, manifestSha, errors.Count == 0 ? "applied" : "conflicts", sourcePathForRecord);
                report = new SceneRegistrationReport(batch.Id, version.Id, batch.Outcome, status, nodes.Count, kinds, errors, warnings, manifestSha);
                AuditLog.Add(db, null, now, "scene.version.register", "SceneModelVersion", version.Id.ToString(),
                    after: new { modelCode, versionNumber, revision, status, nodes = nodes.Count, errors = errors.Count });
            }
            batch.ReportJson = Json.Serialize(report);
            db.ReferenceImportBatches.Add(batch);
            if (rtgSheet is not null && report.Outcome == "applied")
                RtgModelReference.AddObservations(db, rtgSheet, family.Id, batch.Id, now);
            await db.SaveChangesAsync(ct);
            if (tx is not null) await tx.CommitAsync(ct);
            return report;
        });
    }

    private ReferenceImportBatch NewBatch(DateTime started, string runBy, string sha, string outcome, string source) => new()
    {
        Id = Guid.CreateVersion7(), Kind = "sceneVersion", SourceName = source, SourceSha256 = sha, Outcome = outcome, StartedUtc = started,
        CompletedUtc = clock.UtcNow, RunBy = runBy, ReportJson = "{}",
    };

    private static void ReadGlb(byte[] glb, Dictionary<string, int> names, List<string> keyed, List<string> errors)
    {
        if (glb.Length < 20 || Encoding.ASCII.GetString(glb, 0, 4) != "glTF") { errors.Add("asset is not a GLB"); return; }
        var chunkLength = BitConverter.ToInt32(glb, 12);
        if (Encoding.ASCII.GetString(glb, 16, 4) != "JSON") { errors.Add("GLB first chunk is not JSON"); return; }
        using var gltf = JsonDocument.Parse(glb.AsMemory(20, chunkLength));
        var root = gltf.RootElement;
        if (root.TryGetProperty("buffers", out var buffers))
            foreach (var b in buffers.EnumerateArray())
                if (b.TryGetProperty("uri", out _)) errors.Add("GLB references an external buffer URI");
        if (root.TryGetProperty("images", out var images))
            foreach (var i in images.EnumerateArray())
                if (i.TryGetProperty("uri", out _)) errors.Add("GLB references an external image URI");
        foreach (var n in root.GetProperty("nodes").EnumerateArray())
        {
            if (n.TryGetProperty("name", out var nm) && nm.GetString() is { } name) names[name] = names.GetValueOrDefault(name) + 1;
            if (n.TryGetProperty("extras", out var ex) && ex.ValueKind == JsonValueKind.Object && ex.TryGetProperty("nodeKey", out var k) && k.GetString() is { } key) keyed.Add(key);
        }
    }

    private static bool BoundsOk(JsonElement b)
    {
        if (b.ValueKind != JsonValueKind.Object || !b.TryGetProperty("min", out var min) || !b.TryGetProperty("max", out var max)) return false;
        var lo = min.EnumerateArray().Select(x => x.GetDouble()).ToArray();
        var hi = max.EnumerateArray().Select(x => x.GetDouble()).ToArray();
        return lo.Length == 3 && hi.Length == 3 && lo.Concat(hi).All(double.IsFinite) && Enumerable.Range(0, 3).All(i => hi[i] >= lo[i]);
    }

    private static string? OptString(JsonElement e, string name) => e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];
}
