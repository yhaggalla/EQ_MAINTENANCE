using System.Runtime.Versioning;
using System.Text.Json;
using System.Text.Json.Nodes;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ad;

/// <summary>
/// Repair-U2ad: the Admin "Validate against ..." button (a request without mappings and noVisual) moves a QC / RTG with its workbook
/// list to another scene version. The server carries over the active binding's Admin mappings (the D-503 import remap included) and
/// noVisual notes, and marks the workbook-list parts without an exact-key node as noVisual; exact-key proposals, hotspots and the
/// unaccounted check stay. An explicit request behaves exactly as before.
/// </summary>
public sealed class SceneRebindCarryOverTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly ActorContext Admin = Actors.System("u2ad-test");
    private const string QcScene = "cict-j526a-sts-scene";
    private const string LeftMesh = "trolley.rail.short-rail.left";
    private const string HingeMesh = "trolley.rail.hinge-joint";

    private sealed record Entry(string? NodeKey, Guid? PartPositionId, Guid? SubInstanceId, string Source, string? Note);

    private static async Task<Guid> QcVersionAsync(EqDbContext db, int version) =>
        await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
               where s.Code == QcScene && v.Version == version select v.Id).SingleAsync();

    private static async Task<(Guid Id, Guid VersionId, List<Entry> Entries)> ActiveAsync(EqDbContext db, Guid equipment)
    {
        var binding = await db.EquipmentSceneBindings.AsNoTracking().SingleAsync(b => b.EquipmentId == equipment && b.Status == BindingStatuses.Active);
        var entries = await db.SceneBindingEntries.AsNoTracking().Where(e => e.BindingId == binding.Id)
            .Select(e => new Entry(e.NodeKey, e.PartPositionId, e.SubInstanceId, e.Source, e.Note)).ToListAsync();
        return (binding.Id, binding.SceneModelVersionId, entries);
    }

    private static async Task<(Guid BindingId, string Version, JsonElement Report)> ValidateAsync(EqDbContext db, Guid equipment, ValidateBinding body)
    {
        var outcome = await new SceneBindingAdmin(db, Clock).ValidateAsync(Admin, equipment, body, default);
        db.ChangeTracker.Clear();
        var json = JsonSerializer.SerializeToElement(outcome.Body, JsonOptions);
        return (json.GetProperty("bindingId").GetGuid(), json.GetProperty("version").GetString()!, json.GetProperty("report"));
    }

    private static async Task ActivateAsync(EqDbContext db, Guid equipment, (Guid BindingId, string Version, JsonElement Report) draft)
    {
        var outcome = await new SceneBindingAdmin(db, Clock).ActivateAsync(Admin, equipment, new ActivateBinding(draft.BindingId, draft.Version), default);
        db.ChangeTracker.Clear();
        Assert.Equal("active", JsonSerializer.SerializeToElement(outcome.Body, JsonOptions).GetProperty("status").GetString());
    }

    private static int Int(JsonElement report, string name) => report.GetProperty(name).GetInt32();

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Empty_validation_carries_the_active_binding_over_to_another_scene_version()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ad-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ad-test", default);
            db.ChangeTracker.Clear();
            var (v1, v3) = (await QcVersionAsync(db, 1), await QcVersionAsync(db, 3));
            var qc01 = await database.EquipmentIdAsync("QC01");

            // Repair-U2ae (D-544): the demo seed now moves a new QC binding to version 4 after the workbook import. Test setup only:
            // QC01's superseded version 3 binding (made before the import, with the import's D-503 remap) is made active again.
            var moved = await ActiveAsync(db, qc01);
            Assert.Equal(await QcVersionAsync(db, 4), moved.VersionId);
            var v3Binding = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.EquipmentId == qc01 && b.SceneModelVersionId == v3
                && b.Status == BindingStatuses.Superseded).Select(b => b.Id).SingleAsync();
            await db.EquipmentSceneBindings.Where(b => b.Id == moved.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Superseded));
            await db.EquipmentSceneBindings.Where(b => b.Id == v3Binding).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Active));

            // The seeded state matches the user's preview: QC01 is bound to v3 before the workbook import, so its workbook parts
            // without a model part are not in the binding, and the import's D-503 remap is an Admin mapping on the left short-rail mesh.
            var seeded = await ActiveAsync(db, qc01);
            Assert.Equal(v3, seeded.VersionId);
            var active = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == qc01 && p.State == PositionStates.Active).ToListAsync();
            Assert.Equal(341, active.Count(p => p.ComponentWorkbookRow != null));
            var shortRail = active.Single(p => p.ComponentWorkbookRow != null && p.DisplayName == "Short rail - left side");
            var remap = seeded.Entries.Single(e => e.NodeKey == LeftMesh);
            Assert.Equal((shortRail.Id, BindingSources.AdminMapping), (remap.PartPositionId, remap.Source));
            Assert.False(string.IsNullOrWhiteSpace(remap.Note));
            var nodeKeys = (await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == v1 && n.Kind == SceneNodeKinds.Position)
                .Select(n => n.NodeKey).ToListAsync()).ToHashSet(StringComparer.Ordinal);
            var withoutNode = active.Where(p => p.Id != shortRail.Id && !nodeKeys.Contains(p.SemanticKey)).ToList();
            Assert.NotEmpty(withoutNode);
            Assert.All(withoutNode, p => Assert.NotNull(p.ComponentWorkbookRow));

            // The short rail's own key is the hinge-joint node (D-503): without its remap an exact-key validation binds it there.
            var shortRailOwnNode = nodeKeys.Contains(shortRail.SemanticKey);

            // 1. An explicit request behaves exactly as before: no defaults, the remap is not carried, the workbook parts stay unaccounted.
            var explicitDraft = await ValidateAsync(db, qc01, new ValidateBinding(v1, null, [new BindingNoVisual(withoutNode[0].Id, "Explicit note")]));
            var explicitReport = explicitDraft.Report;
            Assert.False(explicitReport.GetProperty("ok").GetBoolean());
            Assert.False(explicitReport.GetProperty("defaultsApplied").GetBoolean());
            Assert.Equal((0, 1, 0, 0, 0), (Int(explicitReport, "adminMappings"), Int(explicitReport, "noVisual"),
                Int(explicitReport, "carriedMappings"), Int(explicitReport, "carriedNoVisual"), Int(explicitReport, "workbookNoVisual")));
            Assert.Equal(withoutNode.Count - 1 + (shortRailOwnNode ? 0 : 1), Int(explicitReport, "unaccountedCount"));
            Assert.Equal(!shortRailOwnNode, explicitReport.GetProperty("unaccountedPositions").EnumerateArray().Any(x => x.GetString() == shortRail.SemanticKey));
            Assert.Equal(0, Int(explicitReport, "errorCount"));

            // 2. The web button (no mappings, no noVisual) from v3 to v1: remap carried with its note, workbook parts noVisual, ok.
            var toV1 = await ValidateAsync(db, qc01, new ValidateBinding(v1, null, null));
            var report = toV1.Report;
            Assert.True(report.GetProperty("ok").GetBoolean(), report.ToString());
            Assert.True(report.GetProperty("defaultsApplied").GetBoolean());
            Assert.Equal(seeded.Id, report.GetProperty("defaultsFromBindingId").GetGuid());
            Assert.Equal(seeded.Entries.Count(e => e.Source == BindingSources.AdminMapping && (e.PartPositionId is null || active.Any(p => p.Id == e.PartPositionId))),
                Int(report, "carriedMappings"));
            Assert.Equal((withoutNode.Count, 0, 0), (Int(report, "workbookNoVisual"), Int(report, "carriedNoVisual"), Int(report, "errorCount")));
            Assert.Equal(0, Int(report, "unaccountedCount"));
            await ActivateAsync(db, qc01, toV1);
            var onV1 = await ActiveAsync(db, qc01);
            Assert.Equal(v1, onV1.VersionId);
            Assert.Equal(remap, onV1.Entries.Single(e => e.NodeKey == LeftMesh));
            Assert.All(onV1.Entries.Where(e => e.Source == BindingSources.NoVisual), e => Assert.Equal(SceneBindingAdmin.WorkbookNoVisualNote, e.Note));

            // Test setup only: an Admin's own note on one noVisual part, and a workbook part created after activation (no entry).
            var noted = withoutNode[0].Id;
            var later = withoutNode[1].Id;
            const string AdminNote = "Checked on site: no separate mesh (U2ad test)";
            await db.SceneBindingEntries.Where(e => e.BindingId == onV1.Id && e.PartPositionId == noted).ExecuteUpdateAsync(u => u.SetProperty(e => e.Note, AdminNote));
            await db.SceneBindingEntries.Where(e => e.BindingId == onV1.Id && e.PartPositionId == later).ExecuteDeleteAsync();

            // 3. The user's case: v1 -> v3 with the button. Remap kept on the same node, notes kept, the later part defaulted.
            var toV3 = await ValidateAsync(db, qc01, new ValidateBinding(v3, [], []));
            report = toV3.Report;
            Assert.True(report.GetProperty("ok").GetBoolean(), report.ToString());
            Assert.Equal(onV1.Id, report.GetProperty("defaultsFromBindingId").GetGuid());
            // Repair-U2ad2 N2: carried default notes count as workbook defaults; only the Admin's own note counts as carried.
            Assert.Equal((1, withoutNode.Count - 1), (Int(report, "carriedNoVisual"), Int(report, "workbookNoVisual")));
            Assert.Empty(report.GetProperty("carriedSkipped").EnumerateArray());
            Assert.Empty(report.GetProperty("orphans").EnumerateArray());
            Assert.Empty(report.GetProperty("changed").EnumerateArray());
            await ActivateAsync(db, qc01, toV3);
            var onV3 = await ActiveAsync(db, qc01);
            Assert.Equal(v3, onV3.VersionId);
            Assert.Equal(remap, onV3.Entries.Single(e => e.NodeKey == LeftMesh));
            Assert.Equal(AdminNote, onV3.Entries.Single(e => e.PartPositionId == noted).Note);
            Assert.Equal((null, BindingSources.NoVisual, SceneBindingAdmin.WorkbookNoVisualNote),
                onV3.Entries.Where(e => e.PartPositionId == later).Select(e => (e.NodeKey, e.Source, e.Note)).Single());
            // Every active position is accounted for once; the hotspots are bound as before.
            Assert.Equal(active.Select(p => p.Id).Order(), onV3.Entries.Where(e => e.PartPositionId != null).Select(e => e.PartPositionId!.Value).Order());
            Assert.Equal(seeded.Entries.Count(e => e.SubInstanceId != null), onV3.Entries.Count(e => e.SubInstanceId != null));

            // The viewer read: nothing unbound, the workbook parts listed as noVisual (shown at their Sub Assembly anchor by the web).
            var scene = JsonSerializer.SerializeToElement(await new SceneRead(db, new ProtectedFiles(new FileSystemFileStore(storage.FullName)))
                .EquipmentSceneAsync(qc01, default), JsonOptions);
            Assert.True(scene.GetProperty("available").GetBoolean());
            Assert.Empty(scene.GetProperty("issues").GetProperty("unboundActivePositionIds").EnumerateArray());
            Assert.Equal(withoutNode.Select(p => p.Id).Order(), scene.GetProperty("noVisualPositionIds").EnumerateArray().Select(x => x.GetGuid()).Order());
            Assert.Equal(shortRail.Id, scene.GetProperty("entries").EnumerateArray().Single(e => e.GetProperty("nodeKey").GetString() == LeftMesh)
                .GetProperty("partPositionId").GetGuid());

            // 3b. Repair-U2ad2 L1 / L2 / M1: a version 5 (a test copy of version 3; Repair-U2ae made the real version 4) whose
            // manifest reclassifies the left short-rail and hinge-joint nodes, and a
            // carried mapping (test setup) onto a node of another sub mechanism.
            Assert.Equal(HingeMesh, shortRail.SemanticKey); // the short rail's own key names the hinge-joint node
            var codeOf = await (from s in db.SubMechanismInstances join d in db.SubMechanismDefinitions on s.SubDefinitionId equals d.Id
                                where s.EquipmentId == qc01 select new { s.Id, d.Code }).ToDictionaryAsync(x => x.Id, x => x.Code);
            var other = await db.SubMechanismDefinitions.AsNoTracking().Include(d => d.Main)
                .Where(d => d.IsActive && !d.IsReserved && d.Main!.IsActive && d.Code != codeOf[shortRail.SubInstanceId]).OrderBy(d => d.Code).FirstAsync();
            var mapped = withoutNode.First(p => p.Id != noted && p.Id != later);
            var boundOnV3 = onV3.Entries.Select(e => e.NodeKey).OfType<string>().ToHashSet(StringComparer.Ordinal);
            var foreignNode = (await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == v3 && n.Kind == SceneNodeKinds.Position)
                .Select(n => new { n.NodeKey, n.SubCode }).ToListAsync())
                .First(n => !boundOnV3.Contains(n.NodeKey) && n.NodeKey is not LeftMesh and not HingeMesh && n.SubCode != codeOf[mapped.SubInstanceId]).NodeKey;
            await db.SceneBindingEntries.Where(e => e.BindingId == onV3.Id && e.PartPositionId == mapped.Id).ExecuteUpdateAsync(u => u
                .SetProperty(e => e.NodeKey, foreignNode).SetProperty(e => e.Source, BindingSources.AdminMapping).SetProperty(e => e.Note, "Test-setup mapping (U2ad2)"));
            var v4Dir = Directory.CreateTempSubdirectory("eq-u2ad2-v4-");
            try
            {
                var v3Dir = P06Database.Ref($"artifacts/models/{QcScene}/3");
                File.Copy(Path.Combine(v3Dir, "scene.glb"), Path.Combine(v4Dir.FullName, "scene.glb"));
                var manifest = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(v3Dir, "manifest.json")))!.AsObject();
                manifest["version"] = 5;
                foreach (var n in manifest["nodes"]!.AsArray().Where(n => (string?)n!["key"] is LeftMesh or HingeMesh))
                {
                    n!["classification"]!["main"] = other.Main!.Code;
                    n["classification"]!["sub"] = other.Code;
                }
                await File.WriteAllTextAsync(Path.Combine(v4Dir.FullName, "manifest.json"), manifest.ToJsonString());
                var registered = await new SceneRegistrar(db, Clock).RegisterAsync(v4Dir.FullName, "test/u2ad2-v4", "u2ad2-test", default);
                Assert.True(registered.Status == SceneVersionStatuses.Validated, string.Join("; ", registered.Errors));
            }
            finally { v4Dir.Delete(recursive: true); }
            db.ChangeTracker.Clear();
            var v4 = await QcVersionAsync(db, 5);
            var toV4 = await ValidateAsync(db, qc01, new ValidateBinding(v4, null, null));
            report = toV4.Report;
            Assert.False(report.GetProperty("ok").GetBoolean());
            // L1: both failing carried mappings are reported, not errors.
            var skipped = report.GetProperty("carriedSkipped").EnumerateArray().Select(x => x.GetString()!).ToList();
            Assert.Equal(2, Int(report, "carriedSkippedCount"));
            Assert.Contains(skipped, x => x.StartsWith($"{LeftMesh} -> B4: classification {other.Code}", StringComparison.Ordinal));
            Assert.Contains(skipped, x => x.StartsWith($"{foreignNode} -> B4: classification", StringComparison.Ordinal));
            // M1 / L2: the short rail's own key names the reclassified hinge node: it is not defaulted, exact-key reports B4 as before.
            Assert.Equal([$"B4: node {HingeMesh} classification {other.Code} differs from the position's sub mechanism {codeOf[shortRail.SubInstanceId]}"],
                report.GetProperty("errors").EnumerateArray().Select(x => x.GetString()!).ToArray());
            Assert.Equal([HingeMesh], report.GetProperty("unaccountedPositions").EnumerateArray().Select(x => x.GetString()!).ToArray());
            // L1: the mapped workbook part falls back to the workbook default and the change is listed.
            Assert.Contains($"{foreignNode} -> (no visual)", report.GetProperty("changed").EnumerateArray().Select(x => x.GetString()));
            Assert.Equal((1, withoutNode.Count - 1), (Int(report, "carriedNoVisual"), Int(report, "workbookNoVisual")));
            Assert.Equal((null, BindingSources.NoVisual, SceneBindingAdmin.WorkbookNoVisualNote), await db.SceneBindingEntries.AsNoTracking()
                .Where(e => e.BindingId == toV4.BindingId && e.PartPositionId == mapped.Id).Select(e => new ValueTuple<string?, string, string?>(e.NodeKey, e.Source, e.Note)).SingleAsync());
            await Assert.ThrowsAsync<EqProblemException>(() => ActivateAsync(db, qc01, toV4));
            db.ChangeTracker.Clear();
            Assert.Equal(onV3.Id, (await ActiveAsync(db, qc01)).Id);

            // 4. A non-workbook active position without a scene key is reported as today (ok = false, activation refused).
            var fleet = new FleetAdmin(db, Clock);
            var sub = await (from s in db.SubMechanismInstances join m in db.MainMechanismInstances on s.MainInstanceId equals m.Id
                             where s.EquipmentId == qc01 && s.State == InstanceStates.Active && m.State == InstanceStates.Active select s.Id).FirstAsync();
            var added = JsonSerializer.SerializeToElement((await fleet.AddPositionAsync(Admin, qc01,
                new AddPosition("U2ad records-only part", sub, "repair-u2ad.records-only", PositionKinds.Serialized, null, null, null, null), default)).Body, JsonOptions);
            var extraId = added.GetProperty("id").GetGuid();
            await fleet.ConfirmPositionsAsync(Admin, qc01, new ConfirmPositions([extraId]), default);
            db.ChangeTracker.Clear();
            var refused = await ValidateAsync(db, qc01, new ValidateBinding(v3, null, null));
            Assert.False(refused.Report.GetProperty("ok").GetBoolean());
            Assert.Equal(["repair-u2ad.records-only"], refused.Report.GetProperty("unaccountedPositions").EnumerateArray().Select(x => x.GetString()!).ToArray());
            Assert.Equal((0, 1, withoutNode.Count - 1), (Int(refused.Report, "errorCount"), Int(refused.Report, "carriedNoVisual"), Int(refused.Report, "workbookNoVisual")));
            var conflict = await Assert.ThrowsAsync<EqProblemException>(() => ActivateAsync(db, qc01, refused));
            Assert.Equal("binding_orphans_unresolved", conflict.Code);
            db.ChangeTracker.Clear();
            Assert.Equal(onV3.Id, (await ActiveAsync(db, qc01)).Id);
            // An explicit noVisual for that part is the Admin's way to account for it, exactly as before (no defaults added).
            var explicitOnly = await ValidateAsync(db, qc01, new ValidateBinding(v3, null, [new BindingNoVisual(extraId, "Records only (test)")]));
            Assert.False(explicitOnly.Report.GetProperty("defaultsApplied").GetBoolean());
            Assert.Equal(withoutNode.Count + (shortRailOwnNode ? 0 : 1), Int(explicitOnly.Report, "unaccountedCount"));

            // 5. RTG shares the code: RTG01 re-validated against its own version with the button carries its import links and is ok.
            var rtg01 = await database.EquipmentIdAsync("RTG01");
            var rtgActive = await ActiveAsync(db, rtg01);
            var rtgPositions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == rtg01 && p.State == PositionStates.Active).ToListAsync();
            var rtgDraft = await ValidateAsync(db, rtg01, new ValidateBinding(rtgActive.VersionId, null, null));
            Assert.True(rtgDraft.Report.GetProperty("ok").GetBoolean(), rtgDraft.Report.ToString());
            Assert.Equal(rtgActive.Entries.Count(e => e.Source == BindingSources.AdminMapping && (e.PartPositionId is null || rtgPositions.Any(p => p.Id == e.PartPositionId))),
                Int(rtgDraft.Report, "carriedMappings"));
            Assert.True(Int(rtgDraft.Report, "workbookNoVisual") > 0);
            await ActivateAsync(db, rtg01, rtgDraft);
            var rtgAfter = await ActiveAsync(db, rtg01);
            Assert.Equal(rtgPositions.Select(p => p.Id).Order(), rtgAfter.Entries.Where(e => e.PartPositionId != null).Select(e => e.PartPositionId!.Value).Order());
            // Every node binding of the previous RTG binding for a still active position stays on its node.
            var activeRtg = rtgPositions.Select(p => p.Id).ToHashSet();
            var afterNodes = rtgAfter.Entries.Where(e => e.NodeKey != null).Select(e => (e.NodeKey, e.PartPositionId, e.SubInstanceId)).ToHashSet();
            Assert.All(rtgActive.Entries.Where(e => e.NodeKey != null && (e.PartPositionId is null || activeRtg.Contains(e.PartPositionId.Value))),
                e => Assert.Contains((e.NodeKey, e.PartPositionId, e.SubInstanceId), afterNodes));
            // A noVisual part keeps its earlier note or is a workbook-list part with the default note.
            var rtgNotes = rtgActive.Entries.Where(e => e.Source == BindingSources.NoVisual).ToDictionary(e => e.PartPositionId!.Value, e => e.Note);
            Assert.All(rtgAfter.Entries.Where(e => e.Source == BindingSources.NoVisual), e => Assert.True(
                rtgNotes.TryGetValue(e.PartPositionId!.Value, out var note) ? note == e.Note
                    : e.Note == SceneBindingAdmin.WorkbookNoVisualNote && rtgPositions.Single(p => p.Id == e.PartPositionId).ComponentWorkbookRow != null));
        }
        finally { storage.Delete(recursive: true); }
    }
}
