using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2z;

/// <summary>
/// Repair-U2z (U2-C59, D-496..D-498): every workbook row stays an active major spare part with its workbook name on every crane.
/// An earlier step that retired, undesignated or renamed a matched workbook position (QC01 short rails in the user's preview) and a
/// stale duplicate row link no longer survive a repeat import: the import restores them in place, keeping IDs, history and bindings,
/// and a second import is unchanged.
/// Repair-U2z2 (D-499..D-503): user-added major components survive QC and RTG imports, a row link needs the row's sub-assembly, a
/// restore is audited (designation history when the flag returns), and QC "Short rail - left side" is bound to the left short-rail mesh.
/// </summary>
public sealed class WorkbookRestoreTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private sealed record Snapshot(Guid Id, string Equipment, int Row, string Name, Guid? Sub, string? Identity);

    private static async Task<List<Snapshot>> WorkbookPartsAsync(Infrastructure.Persistence.EqDbContext db) =>
        await (from p in db.PartPositions.AsNoTracking()
               join e in db.Equipment on p.EquipmentId equals e.Id
               where p.ComponentWorkbookRow != null && p.State == PositionStates.Active && p.IsMajorSparePart
               orderby e.Code, p.ComponentWorkbookRow
               select new Snapshot(p.Id, e.Code, p.ComponentWorkbookRow!.Value, p.DisplayName, p.ComponentSubAssemblyId, p.ComponentIdentity)).ToListAsync();

    private static async Task<string[]> SearchAsync(Infrastructure.Persistence.EqDbContext db, Guid equipment, string q)
    {
        var list = await new SparePartRegister(db, Clock, new InstallationEngine(db)).ListAsync(equipment, null, null, null, q, false, default);
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(list, JsonOptions));
        return json.RootElement.GetProperty("rows").EnumerateArray().Select(r => r.GetProperty("position").GetProperty("displayName").GetString()!).Order().ToArray();
    }

    private const string LeftMesh = "trolley.rail.short-rail.left";
    private const string HingeMesh = "trolley.rail.hinge-joint";

    /// <summary>What picking a mesh opens (web resolvePick over the equipment scene): only an active position in the register.</summary>
    private static async Task<Dictionary<string, string?>> PickedAsync(Infrastructure.Persistence.EqDbContext db, string storage, Guid equipment)
    {
        var scene = JsonSerializer.SerializeToElement(await new SceneRead(db, new ProtectedFiles(new FileSystemFileStore(storage))).EquipmentSceneAsync(equipment, default), JsonOptions);
        Assert.True(scene.GetProperty("available").GetBoolean());
        var active = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == equipment && p.State == PositionStates.Active)
            .ToDictionaryAsync(p => p.Id, p => p.IsMajorSparePart ? p.DisplayName : null);
        return scene.GetProperty("entries").EnumerateArray().Where(e => e.GetProperty("partPositionId").ValueKind == JsonValueKind.String)
            .Select(e => (Node: e.GetProperty("nodeKey").GetString()!, Id: e.GetProperty("partPositionId").GetGuid()))
            .Where(e => e.Node is LeftMesh or HingeMesh or "trolley.rail.short-rail.right")
            .ToDictionary(e => e.Node, e => active.TryGetValue(e.Id, out var name) ? name ?? "(active, not in the register)" : null);
    }

    private static async Task AssertShortRailMeshesAsync(Infrastructure.Persistence.EqDbContext db, string storage)
    {
        var qcs = await db.Equipment.AsNoTracking().Where(e => e.NormalizedCode.StartsWith("QC")).Select(e => new { e.Id, e.Code }).ToListAsync();
        Assert.Equal(14, qcs.Count);
        foreach (var qc in qcs)
        {
            var picked = await PickedAsync(db, storage, qc.Id);
            Assert.True(picked.TryGetValue(LeftMesh, out var left) && left == "Short rail - left side", $"{qc.Code}: {LeftMesh} opens {left ?? "nothing"}");
            Assert.Equal("Short rail - right side", picked["trolley.rail.short-rail.right"]);
            // The hinge joint stays geometry / area only: its mesh opens no register part.
            Assert.Null(picked.GetValueOrDefault(HingeMesh));
        }
    }

    [Fact]
    public void The_model_has_no_pending_migration_changes()
    {
        // Repair-U2z needs no schema change; this keeps the EF snapshot honest without the dotnet-ef tool (no database needed).
        using var db = new Infrastructure.Persistence.EqDbContext(new DbContextOptionsBuilder<Infrastructure.Persistence.EqDbContext>()
            .UseSqlServer("Server=(localdb)\\none;Database=none", sql => sql.MigrationsHistoryTable(Infrastructure.Persistence.EqDbContext.MigrationsHistoryTable,
                Infrastructure.Persistence.EqDbContext.Schema)).Options);
        Assert.False(db.Database.HasPendingModelChanges());
    }

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Repeat_import_restores_retired_undesignated_and_renamed_workbook_parts_in_place()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2z-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2z-test", default);
            var expected = await WorkbookPartsAsync(db);
            Assert.All(expected.GroupBy(p => p.Equipment), crane => Assert.Equal(crane.Key.StartsWith("QC", StringComparison.Ordinal) ? 341 : 164, crane.Count()));
            Assert.Equal(14 * 341 + 46 * 164, expected.Count);

            var qc01 = await database.EquipmentIdAsync("QC01");
            var shortRails = new[] { "Base plate - left side", "Base plate - right side", "Locating block", "Rail clips & bolts", "Rest plate - left side",
                "Rest plate - right side", "Short rail - left side", "Short rail - right side" };
            Assert.Equal(shortRails, await SearchAsync(db, qc01, "short"));
            // D-503: a fresh seed already binds QC "Short rail - left side" to the left short-rail mesh on every QC.
            await AssertShortRailMeshesAsync(db, storage.FullName);
            var left = expected.Single(p => p.Equipment == "QC01" && p.Name == "Short rail - left side");
            var right = expected.Single(p => p.Equipment == "QC01" && p.Name == "Short rail - right side");
            var rtg = expected.First(p => p.Equipment == "RTG07");
            var staleOwner = await db.PartPositions.AsNoTracking()
                .SingleAsync(p => p.EquipmentId == qc01 && p.SemanticKey == "trolley.rail.short-rail.left");
            Assert.Equal(PositionStates.Deactivated, staleOwner.State);
            // L1: two QC01 parts with one name under different sub-assemblies, their row numbers swapped (a renumbered workbook).
            var twins = expected.Where(p => p.Equipment == "QC01").GroupBy(p => p.Name).First(g => g.Select(p => p.Sub).Distinct().Count() > 1).Take(2).ToArray();

            // M1: a major component a user adds on an RTG (and on a QC) under a sub-assembly stays active through the imports.
            var profile = await db.UserProfiles.AsNoTracking().OrderBy(p => p.ProfileId).FirstAsync();
            var user = new ActorContext(profile.ProfileId, profile.PortalSubjectId, "u2z2-test");
            var register = new SparePartRegister(db, Clock, new InstallationEngine(db));
            async Task<Guid> AddAsync(Guid equipment, Guid sub)
            {
                var added = JsonSerializer.SerializeToElement((await register.AddAsync(user, equipment, new AddSparePart(null, null, null, "notRecorded", null,
                    null, "Test brand", null, null, null, sub, "U2z2 user-added component", 1, null, 24), default)).Body, JsonOptions);
                db.ChangeTracker.Clear();
                return added.GetProperty("position").GetProperty("id").GetGuid();
            }
            var rtgAdded = await AddAsync(await database.EquipmentIdAsync("RTG07"), rtg.Sub!.Value);
            var qcAdded = await AddAsync(qc01, expected.First(p => p.Equipment == "QC01").Sub!.Value);

            var history = await db.SparePartConditionHistory.CountAsync();
            var bindings = await db.SceneBindingEntries.AsNoTracking().Where(b => b.PartPositionId != null)
                .OrderBy(b => b.Id).Select(b => new { b.Id, b.PartPositionId, b.NodeKey }).ToListAsync();

            // The preview state (test setup only): QC01's short rails retired / taken out of the register, an RTG part renamed and
            // retired, and a stale second link to the left short rail's workbook row (the old import threw on such a duplicate).
            await db.PartPositions.Where(p => p.Id == left.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.State, PositionStates.Deactivated));
            await db.PartPositions.Where(p => p.Id == right.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.IsMajorSparePart, false)
                .SetProperty(p => p.DisplayName, "Short trolley rails - right (SAGT)"));
            await db.PartPositions.Where(p => p.Id == rtg.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.State, PositionStates.Deactivated)
                .SetProperty(p => p.DisplayName, "Renamed by an earlier step"));
            Assert.Equal(shortRails.Except(["Short rail - left side", "Short rail - right side"]).ToArray(), await SearchAsync(db, qc01, "short"));
            // L3: the stale link's owner is active and carries another component identity in the same sub-assembly.
            await db.PartPositions.Where(p => p.Id == staleOwner.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentWorkbookRow, left.Row)
                .SetProperty(p => p.State, PositionStates.Active).SetProperty(p => p.ComponentSubAssemblyId, left.Sub)
                .SetProperty(p => p.ComponentIdentity, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData("stale link owner"u8)).ToLowerInvariant()));
            await db.PartPositions.Where(p => p.Id == twins[0].Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentWorkbookRow, twins[1].Row));
            await db.PartPositions.Where(p => p.Id == twins[1].Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.ComponentWorkbookRow, twins[0].Row));

            var qc = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("imported", qc.Outcome);
            Assert.Equal((2, 1), (qc.Equipment.Single(e => e.Code == "QC01").Restored, qc.Equipment.Single(e => e.Code == "QC01").Retired));
            Assert.All(qc.Equipment.Where(e => e.Code != "QC01"), e => Assert.Equal((0, 0), (e.Restored, e.Retired)));
            Assert.All(qc.Equipment, e => Assert.Equal((341, 341, 0), (e.SourceRows, e.Existing, e.New)));
            // Repair-U2y step 2 (D-506): a restore keeps the workbook facts, so nothing is refreshed on a fresh seed.
            Assert.All(qc.Equipment, e => Assert.Equal((0, 0), (e.Refreshed, e.Remapped)));
            var rtgReport = await new RtgPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("imported", rtgReport.Outcome);
            Assert.Equal(1, rtgReport.Equipment.Single(e => e.Code == "RTG07").Restored);
            Assert.All(rtgReport.Equipment, e => Assert.Equal((164, 164, 0, 0, 0), (e.SourceRows, e.Existing, e.New, e.Retired, e.Refreshed)));

            // Same IDs, names, rows and hierarchy (the twins have their own rows back); scene bindings untouched; nothing deleted.
            Assert.Equal(expected, await WorkbookPartsAsync(db));
            Assert.Equal(shortRails, await SearchAsync(db, qc01, "short"));
            Assert.Equal(bindings, await db.SceneBindingEntries.AsNoTracking().Where(b => b.PartPositionId != null)
                .OrderBy(b => b.Id).Select(b => new { b.Id, b.PartPositionId, b.NodeKey }).ToListAsync());
            var stale = await db.PartPositions.AsNoTracking().SingleAsync(p => p.Id == staleOwner.Id);
            Assert.Equal((PositionStates.Deactivated, left.Row), (stale.State, stale.ComponentWorkbookRow));
            Assert.All(await db.PartPositions.AsNoTracking().Where(p => p.Id == rtgAdded || p.Id == qcAdded).ToListAsync(),
                p => Assert.Equal((PositionStates.Active, true, (int?)null), (p.State, p.IsMajorSparePart, p.ComponentWorkbookRow)));

            // L2: one audit per restored position with before / after; a designation history row only where the flag came back.
            var audits = await db.AuditEntries.AsNoTracking().Where(a => a.Action == "position.restore").ToListAsync();
            Assert.Equal(new[] { left.Id, right.Id, rtg.Id }.Select(id => id.ToString()).Order(), audits.Select(a => a.EntityId).Order());
            Assert.Contains("\"state\":\"deactivated\"", audits.Single(a => a.EntityId == left.Id.ToString()).BeforeJson);
            Assert.Contains("Short trolley rails - right (SAGT)", audits.Single(a => a.EntityId == right.Id.ToString()).BeforeJson);
            Assert.Equal(history + 1, await db.SparePartConditionHistory.CountAsync());
            var designation = await db.SparePartConditionHistory.AsNoTracking().Where(h => h.Source == "designation" && h.PartPositionId == right.Id).SingleAsync();
            var registerRow = await db.SparePartConditions.AsNoTracking().SingleAsync(c => c.PartPositionId == right.Id);
            Assert.Equal(registerRow.Revision, designation.Revision);
            Assert.StartsWith(PartWorkbookImporter.RestoreReasonPrefix, designation.Reason);
            Assert.Contains("\"isMajorSparePart\":true", designation.AfterJson, StringComparison.OrdinalIgnoreCase);

            // Idempotent: the preview shows nothing to restore and a repeat import is unchanged.
            var preview = JsonSerializer.SerializeToElement(await new QcPartImporter(db, Clock).PreviewAsync(default), JsonOptions);
            Assert.All(preview.GetProperty("equipment").EnumerateArray(), e => Assert.Equal(0, e.GetProperty("restored").GetInt32()));
            Assert.Equal("unchanged", (await new QcPartImporter(db, Clock).ImportAsync(default)).Outcome);
            Assert.Equal("unchanged", (await new RtgPartImporter(db, Clock).ImportAsync(default)).Outcome);
            await AssertShortRailMeshesAsync(db, storage.FullName);

            // D-503 upgrade: an existing database from before Repair-U2z2, where the hinge-joint mesh opens "Short rail - left side" and
            // the left short-rail mesh its retired legacy position (QC02: the left mesh unbound, as after an exact-key validation).
            // Repair-U2ae (D-544): such a database has the version 3 bindings the seed made before the import (it now moves them to v4).
            Assert.Equal(14, await RepairU2ae.QcDemoBindings.RestoreVersion3Async(db));
            var active = db.EquipmentSceneBindings.Where(b => b.Status == BindingStatuses.Active).Select(b => b.Id);
            var meshes = await db.SceneBindingEntries.AsNoTracking().Where(e => active.Contains(e.BindingId) && (e.NodeKey == LeftMesh || e.NodeKey == HingeMesh)).ToListAsync();
            Assert.Equal(28, meshes.Count);
            foreach (var pair in meshes.GroupBy(e => e.BindingId))
            {
                var (hinge, mesh) = (pair.Single(e => e.NodeKey == HingeMesh), pair.Single(e => e.NodeKey == LeftMesh));
                var (hingeId, meshId, hingeOwner, meshOwner) = (hinge.Id, mesh.Id, hinge.PartPositionId, mesh.PartPositionId);
                await db.SceneBindingEntries.Where(e => e.Id == hingeId || e.Id == meshId).ExecuteUpdateAsync(u => u
                    .SetProperty(e => e.PartPositionId, e => e.Id == hingeId ? meshOwner : hingeOwner)
                    .SetProperty(e => e.Source, BindingSources.ExactKey).SetProperty(e => e.Note, (string?)null));
            }
            var qc02 = await database.EquipmentIdAsync("QC02");
            await db.SceneBindingEntries.Where(e => e.EquipmentId == qc02 && e.NodeKey == LeftMesh && active.Contains(e.BindingId)).ExecuteDeleteAsync();
            Assert.Equal("Short rail - left side", (await PickedAsync(db, storage.FullName, qc01))[HingeMesh]);
            var remaps = await db.AuditEntries.CountAsync(a => a.Action == "scene.binding.remap");
            // Repair-U2y step 2 (R1, D-508): the preview counts the same remaps without writing them.
            var remapPreview = JsonSerializer.SerializeToElement(await new QcPartImporter(db, Clock).PreviewAsync(default), JsonOptions);
            Assert.All(remapPreview.GetProperty("equipment").EnumerateArray(), e => Assert.Equal(1, e.GetProperty("remapped").GetInt32()));
            Assert.Equal(remaps, await db.AuditEntries.CountAsync(a => a.Action == "scene.binding.remap"));
            var remapReport = await new QcPartImporter(db, Clock).ImportAsync(default);
            Assert.Equal("imported", remapReport.Outcome);
            Assert.All(remapReport.Equipment, e => Assert.Equal(1, e.Remapped));
            await AssertShortRailMeshesAsync(db, storage.FullName);
            Assert.Equal(remaps + 14, await db.AuditEntries.CountAsync(a => a.Action == "scene.binding.remap"));
            Assert.False((await PickedAsync(db, storage.FullName, qc02)).ContainsKey(HingeMesh)); // moved: the hinge mesh is unbound
            Assert.Equal(expected, await WorkbookPartsAsync(db));
            Assert.Equal("unchanged", (await new QcPartImporter(db, Clock).ImportAsync(default)).Outcome);
        }
        finally { storage.Delete(recursive: true); }
    }
}
