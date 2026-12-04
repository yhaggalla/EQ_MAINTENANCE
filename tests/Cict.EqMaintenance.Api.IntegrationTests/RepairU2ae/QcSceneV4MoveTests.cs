using System.Runtime.Versioning;
using System.Text.Json;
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

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2ae;

/// <summary>
/// Repair-U2ae2 (L4 of the Repair-U2ae focused review, D-549): the preview path and the D-544 alias skip rules, as repository tests.
/// A. A version 3 binding from before the import, validated with the Repair-U2ad defaults (160 workbook parts without a model part,
///    noVisual), moves to version 4: ok, 310 exact-key / 30 alias / 0 unaccounted, every workbook part on a node, the version 3
///    binding kept as history; validating again changes nothing and a repeat QC import is "unchanged".
/// B-D. An alias row is skipped (the row keeps its carried or default entry) when an Admin noVisual note was written on it (B), when
///    the alias node belongs to another sub mechanism (B4), or when the node is already bound (B5).
/// Each case uses its own QC of one demo-seeded disposable database.
/// </summary>
public sealed class QcSceneV4MoveTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly ActorContext Admin = Actors.System("u2ae2-test");
    private const string QcScene = "cict-j526a-sts-scene";

    private static async Task<Guid> QcVersionAsync(EqDbContext db, int version) =>
        await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
               where s.Code == QcScene && v.Version == version select v.Id).SingleAsync();

    private static async Task<(Guid BindingId, string Version, JsonElement Report)> ValidateAsync(EqDbContext db, Guid equipmentId, Guid versionId)
    {
        var outcome = await new SceneBindingAdmin(db, Clock).ValidateAsync(Admin, equipmentId, new ValidateBinding(versionId, null, null), default);
        db.ChangeTracker.Clear();
        var body = JsonSerializer.SerializeToElement(outcome.Body, JsonOptions);
        return (body.GetProperty("bindingId").GetGuid(), body.GetProperty("version").GetString()!, body.GetProperty("report").Clone());
    }

    private static async Task ActivateAsync(EqDbContext db, Guid equipmentId, (Guid BindingId, string Version, JsonElement Report) draft)
    {
        var outcome = await new SceneBindingAdmin(db, Clock).ActivateAsync(Admin, equipmentId, new ActivateBinding(draft.BindingId, draft.Version), default);
        db.ChangeTracker.Clear();
        Assert.Equal("active", JsonSerializer.SerializeToElement(outcome.Body, JsonOptions).GetProperty("status").GetString());
    }

    /// <summary>The binding the crane had before Repair-U2ae: its superseded version 3 binding active again (the demo seed moved it to 4).</summary>
    private static async Task RestoreVersion3Async(EqDbContext db, Guid equipmentId, Guid v3, Guid v4)
    {
        var current = await db.EquipmentSceneBindings.AsNoTracking().SingleAsync(b => b.EquipmentId == equipmentId && b.Status == BindingStatuses.Active);
        Assert.Equal(v4, current.SceneModelVersionId);
        var earlier = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.EquipmentId == equipmentId && b.SceneModelVersionId == v3
            && b.Status == BindingStatuses.Superseded).OrderByDescending(b => b.ActivatedUtc).Select(b => b.Id).FirstAsync();
        await db.EquipmentSceneBindings.Where(b => b.Id == current.Id).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Superseded));
        await db.EquipmentSceneBindings.Where(b => b.Id == earlier).ExecuteUpdateAsync(u => u.SetProperty(b => b.Status, BindingStatuses.Active));
        db.ChangeTracker.Clear();
    }

    /// <summary>Version 3 with the Repair-U2ad defaults: the state of the user's preview cranes before they move to version 4.</summary>
    private static async Task<(Guid BindingId, string Version, JsonElement Report)> OnVersion3WithDefaultsAsync(EqDbContext db, Guid equipmentId, Guid v3, Guid v4)
    {
        await RestoreVersion3Async(db, equipmentId, v3, v4);
        var onV3 = await ValidateAsync(db, equipmentId, v3);
        await ActivateAsync(db, equipmentId, onV3);
        return onV3;
    }

    private static int I(JsonElement report, string name) => report.GetProperty(name).GetInt32();
    private static string[] Skipped(JsonElement report) => report.GetProperty("aliasSkipped").EnumerateArray().Select(x => x.GetString()!).ToArray();

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Version_3_default_binding_moves_to_version_4_and_alias_rows_are_skipped_by_the_D544_rules()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ae2-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ae2-test", default);
            db.ChangeTracker.Clear();
            var (v3, v4) = (await QcVersionAsync(db, 3), await QcVersionAsync(db, 4));
            var qc = await db.Equipment.AsNoTracking().Where(e => e.Code.StartsWith("QC")).ToDictionaryAsync(e => e.Code, e => e.Id);

            // ---- A. QC01: version 3 with the defaults (160 workbook parts noVisual) -> version 4.
            var a = qc["QC01"];
            var aV3 = await OnVersion3WithDefaultsAsync(db, a, v3, v4);
            Assert.True(aV3.Report.GetProperty("ok").GetBoolean(), aV3.Report.ToString());
            Assert.Equal(160, I(aV3.Report, "noVisual"));
            Assert.Equal(160, I(aV3.Report, "workbookNoVisual"));
            Assert.Equal(0, I(aV3.Report, "aliasMappings"));

            var aV4 = await ValidateAsync(db, a, v4);
            var r = aV4.Report;
            Assert.True(r.GetProperty("ok").GetBoolean(), r.ToString());
            Assert.Equal(310, I(r, "exactKeyProposals"));
            Assert.Equal(30, I(r, "aliasMappings"));
            Assert.Equal(0, I(r, "aliasSkippedCount"));
            Assert.Equal(0, I(r, "noVisual"));
            Assert.Equal(0, I(r, "workbookNoVisual"));
            Assert.Equal(0, I(r, "unaccountedCount"));
            Assert.Equal(0, I(r, "errorCount"));
            Assert.Equal(1, I(r, "carriedMappings"));
            Assert.Equal(19, I(r, "hotspots"));
            Assert.Equal(0, r.GetProperty("orphans").GetArrayLength());
            await ActivateAsync(db, a, aV4);

            var active = await db.EquipmentSceneBindings.AsNoTracking().SingleAsync(b => b.EquipmentId == a && b.Status == BindingStatuses.Active);
            Assert.Equal(v4, active.SceneModelVersionId);
            var entries = await db.SceneBindingEntries.AsNoTracking().Where(e => e.BindingId == active.Id).ToListAsync();
            var workbook = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == a && p.State == PositionStates.Active && p.ComponentWorkbookRow != null).ToListAsync();
            Assert.Equal(341, workbook.Count);
            var byPosition = entries.Where(e => e.PartPositionId != null).ToDictionary(e => e.PartPositionId!.Value);
            Assert.DoesNotContain(workbook, p => !byPosition.TryGetValue(p.Id, out var e) || e.NodeKey is null);
            // History: the version 3 bindings stay superseded, never deleted.
            Assert.True(await db.EquipmentSceneBindings.AsNoTracking().CountAsync(b => b.EquipmentId == a && b.SceneModelVersionId == v3 && b.Status == BindingStatuses.Superseded) >= 2);

            // Validating version 4 again proposes the same parts, now carried.
            var again = await ValidateAsync(db, a, v4);
            Assert.True(again.Report.GetProperty("ok").GetBoolean(), again.Report.ToString());
            Assert.Equal(310, I(again.Report, "exactKeyProposals"));
            Assert.Equal(31, I(again.Report, "carriedMappings"));
            Assert.Equal(0, I(again.Report, "aliasMappings"));
            Assert.Equal(0, I(again.Report, "unaccountedCount"));
            Assert.Equal(0, again.Report.GetProperty("changed").GetArrayLength());

            // A repeat QC workbook import over the active version 4 binding changes nothing.
            var import = await new QcPartImporter(db, Clock).ImportAsync(default);
            db.ChangeTracker.Clear();
            Assert.Equal("unchanged", JsonSerializer.SerializeToElement(import, JsonOptions).GetProperty("outcome").GetString());
            Assert.Equal(entries.Count, await db.SceneBindingEntries.AsNoTracking().CountAsync(e => e.BindingId == active.Id));

            // ---- B. QC02: an Admin noVisual note written on an alias row is kept (the alias is skipped).
            var b = qc["QC02"];
            var bV3 = await OnVersion3WithDefaultsAsync(db, b, v3, v4);
            var bTarget = await db.PartPositions.AsNoTracking().SingleAsync(p => p.EquipmentId == b && p.State == PositionStates.Active
                && p.ComponentWorkbookRow != null && p.DisplayName == "LS Wheel Brake No 03");
            Assert.Equal(1, await db.SceneBindingEntries.Where(e => e.BindingId == bV3.BindingId && e.PartPositionId == bTarget.Id && e.Source == BindingSources.NoVisual)
                .ExecuteUpdateAsync(u => u.SetProperty(e => e.Note, "Admin: not shown in 3D (U2ae2 test)")));
            db.ChangeTracker.Clear();
            var bV4 = await ValidateAsync(db, b, v4);
            Assert.True(bV4.Report.GetProperty("ok").GetBoolean(), bV4.Report.ToString());
            Assert.Equal(29, I(bV4.Report, "aliasMappings"));
            Assert.Equal(1, I(bV4.Report, "aliasSkippedCount"));
            Assert.Equal(1, I(bV4.Report, "carriedNoVisual"));
            Assert.Equal(0, I(bV4.Report, "unaccountedCount"));
            Assert.Contains(Skipped(bV4.Report), s => s.EndsWith("-> gantry.wheel-brake.ls.3: an Admin noVisual note is kept", StringComparison.Ordinal));

            // ---- C. QC03, B4: the alias node's classification differs from the position's sub mechanism (disposable node edit).
            var c = qc["QC03"];
            await OnVersion3WithDefaultsAsync(db, c, v3, v4);
            const string cNode = "gantry.wheel-brake.ws.5";
            var oldSub = (await db.SceneNodes.AsNoTracking().SingleAsync(x => x.SceneModelVersionId == v4 && x.NodeKey == cNode)).SubCode;
            Assert.NotEqual("051", oldSub);
            await db.SceneNodes.Where(x => x.SceneModelVersionId == v4 && x.NodeKey == cNode).ExecuteUpdateAsync(u => u.SetProperty(x => x.SubCode, "051"));
            db.ChangeTracker.Clear();
            try
            {
                var cV4 = await ValidateAsync(db, c, v4);
                Assert.True(cV4.Report.GetProperty("ok").GetBoolean(), cV4.Report.ToString());
                Assert.Equal(29, I(cV4.Report, "aliasMappings"));
                Assert.Equal(1, I(cV4.Report, "aliasSkippedCount"));
                Assert.Equal(1, I(cV4.Report, "workbookNoVisual")); // the row falls back to the workbook default
                Assert.Equal(0, I(cV4.Report, "unaccountedCount"));
                Assert.Contains(Skipped(cV4.Report), s => s.Contains($"-> {cNode}: B4: classification 051 differs from the position's sub mechanism {oldSub}", StringComparison.Ordinal));
            }
            finally
            {
                await db.SceneNodes.Where(x => x.SceneModelVersionId == v4 && x.NodeKey == cNode).ExecuteUpdateAsync(u => u.SetProperty(x => x.SubCode, oldSub));
                db.ChangeTracker.Clear();
            }

            // ---- D. QC04, B5: the alias node is already bound (a carried Admin mapping of another part of the same sub mechanism).
            var d = qc["QC04"];
            var dV3 = await OnVersion3WithDefaultsAsync(db, d, v3, v4);
            const string dNode = "gantry.wheel-brake.ls.1";
            var dOther = await db.PartPositions.AsNoTracking().SingleAsync(p => p.EquipmentId == d && p.State == PositionStates.Active
                && p.ComponentWorkbookRow != null && p.DisplayName == "LS Wheel Brake No 02");
            Assert.Equal(1, await db.SceneBindingEntries.Where(e => e.BindingId == dV3.BindingId && e.PartPositionId == dOther.Id)
                .ExecuteUpdateAsync(u => u.SetProperty(e => e.NodeKey, dNode).SetProperty(e => e.Source, BindingSources.AdminMapping).SetProperty(e => e.Note, "Admin mapping (U2ae2 test)")));
            db.ChangeTracker.Clear();
            var dV4 = await ValidateAsync(db, d, v4);
            Assert.True(dV4.Report.GetProperty("ok").GetBoolean(), dV4.Report.ToString());
            Assert.Equal(2, I(dV4.Report, "carriedMappings"));
            Assert.Equal(28, I(dV4.Report, "aliasMappings")); // its own alias row is not applied either: the part is already carried
            Assert.Equal(1, I(dV4.Report, "aliasSkippedCount"));
            Assert.Equal(0, I(dV4.Report, "unaccountedCount"));
            Assert.Contains(Skipped(dV4.Report), s => s.EndsWith($"-> {dNode}: node already bound", StringComparison.Ordinal));
        }
        finally { storage.Delete(recursive: true); }
    }
}
