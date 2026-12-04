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
/// Repair-U2ae (U2-C64, D-542..D-544): QC scene version 4 gives every 03_12 workbook-list part a model part: 130 own list.* parts
/// (bound by exact key) and 30 rows shown on an existing part through the alias list (bound by the Admin default binding). The demo
/// seed makes new QC bindings on version 3 and moves them to version 4 after the workbook import; the version 3 binding stays as history.
/// </summary>
public sealed class QcSceneV4BindingTests
{
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private const string QcScene = "cict-j526a-sts-scene";

    private static string Normal(string value) => string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).ToUpperInvariant();

    private static async Task<Guid> QcVersionAsync(EqDbContext db, int version) =>
        await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
               where s.Code == QcScene && v.Version == version select v.Id).SingleAsync();

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task Demo_qc_bindings_move_to_version_4_with_a_model_part_for_every_workbook_list_part()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(3));
        var storage = Directory.CreateTempSubdirectory("eq-u2ae-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2ae-test", default);
            db.ChangeTracker.Clear();
            var (v3, v4) = (await QcVersionAsync(db, 3), await QcVersionAsync(db, 4));
            var v4Nodes = await db.SceneNodes.AsNoTracking().Where(n => n.SceneModelVersionId == v4).ToListAsync();
            var listNodes = v4Nodes.Where(n => n.Kind == SceneNodeKinds.Position && n.NodeKey.StartsWith("list.", StringComparison.Ordinal))
                .Select(n => n.NodeKey).ToHashSet(StringComparer.Ordinal);
            Assert.Equal(130, listNodes.Count);
            using var aliasDoc = JsonDocument.Parse(await File.ReadAllBytesAsync(P06Database.Ref("assets/reference/qc-model-part-aliases.json")));
            var aliases = aliasDoc.RootElement.GetProperty("aliases").EnumerateArray()
                .Select(a => (Row: a.GetProperty("row").GetInt32(), Node: a.GetProperty("node").GetString()!,
                    Name: Normal(a.GetProperty("path")[3].GetString()!))).ToList();
            Assert.Equal(30, aliases.Count);
            Assert.Equal(30, aliases.Select(a => a.Node).Distinct(StringComparer.Ordinal).Count());

            var qcs = await db.Equipment.AsNoTracking().Where(e => e.Code.StartsWith("QC")).ToDictionaryAsync(e => e.Code, e => e.Id);
            Assert.Equal(14, qcs.Count);
            var evidence = new Dictionary<string, object>();
            foreach (var (code, id) in qcs.OrderBy(x => x.Key, StringComparer.Ordinal))
            {
                var bindings = await db.EquipmentSceneBindings.AsNoTracking().Where(b => b.EquipmentId == id).ToListAsync();
                var active = bindings.Single(b => b.Status == BindingStatuses.Active);
                Assert.Equal(v4, active.SceneModelVersionId);
                // The version 3 binding made before the import stays as history (superseded, never deleted).
                Assert.Contains(bindings, b => b.SceneModelVersionId == v3 && b.Status == BindingStatuses.Superseded);
                using var reportDoc = JsonDocument.Parse(active.ValidationReportJson);
                var report = reportDoc.RootElement;
                Assert.True(report.GetProperty("ok").GetBoolean(), report.ToString());
                Assert.True(report.GetProperty("defaultsApplied").GetBoolean());
                Assert.True(report.GetProperty("aliasMappings").GetInt32() == 30 && report.GetProperty("aliasSkippedCount").GetInt32() == 0,
                    $"{code}: aliasMappings {report.GetProperty("aliasMappings")}, skipped {report.GetProperty("aliasSkipped")}, carriedSkipped {report.GetProperty("carriedSkipped")}, carried {report.GetProperty("carriedMappings")}, changed {report.GetProperty("changed")}");
                Assert.Equal(19, report.GetProperty("hotspots").GetInt32());

                var positions = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == id && p.State == PositionStates.Active).ToListAsync();
                var workbook = positions.Where(p => p.ComponentWorkbookRow != null).ToList();
                Assert.Equal(341, workbook.Count);
                var entries = await db.SceneBindingEntries.AsNoTracking().Where(e => e.BindingId == active.Id).ToListAsync();
                var byPosition = entries.Where(e => e.PartPositionId != null).ToDictionary(e => e.PartPositionId!.Value);
                Assert.Equal(positions.Select(p => p.Id).Order(), byPosition.Keys.Order());
                // The U2-C64 target: no workbook-list part without its own model part (D-499 user-added parts have no workbook row).
                var withoutNode = workbook.Where(p => byPosition[p.Id].NodeKey is null).Select(p => p.ComponentWorkbookRow!.Value).Order().ToList();
                Assert.Empty(withoutNode);
                Assert.All(listNodes, key => Assert.Contains(entries, e => e.NodeKey == key && e.PartPositionId != null));
                var aliasEntries = entries.Where(e => e.Source == BindingSources.AdminMapping && e.Note != null
                    && e.Note.StartsWith("Repair-U2ae alias (D-544)", StringComparison.Ordinal)).ToList();
                Assert.Equal(aliases.Select(a => a.Node).Order(StringComparer.Ordinal), aliasEntries.Select(e => e.NodeKey!).Order(StringComparer.Ordinal));
                // The alias entry holds the workbook part of its row (matched by its component name within the crane's register).
                Assert.All(aliasEntries, e => Assert.Equal(aliases.Single(a => a.Node == e.NodeKey).Name,
                    Normal(workbook.Single(p => p.Id == e.PartPositionId).DisplayName)));
                var unbound = v4Nodes.Where(n => n.Kind == SceneNodeKinds.Position && !entries.Any(e => e.NodeKey == n.NodeKey)).Select(n => n.NodeKey).ToList();
                evidence[code] = new
                {
                    activeVersion = 4, positionsActive = positions.Count, workbookRows = workbook.Count, workbookWithoutNode = withoutNode.Count,
                    userAddedWithoutRow = positions.Count(p => p.ComponentWorkbookRow == null),
                    entriesBySource = entries.GroupBy(e => e.Source).OrderBy(g => g.Key).ToDictionary(g => g.Key, g => g.Count()),
                    workbookOnListNode = workbook.Count(p => byPosition[p.Id].NodeKey is { } k && listNodes.Contains(k)),
                    workbookOnAliasNode = aliasEntries.Count,
                    workbookOnOtherNode = workbook.Count(p => byPosition[p.Id].NodeKey is { } k && !listNodes.Contains(k)) - aliasEntries.Count,
                    exactKeyProposals = report.GetProperty("exactKeyProposals").GetInt32(), carriedMappings = report.GetProperty("carriedMappings").GetInt32(),
                    aliasMappings = report.GetProperty("aliasMappings").GetInt32(), workbookNoVisual = report.GetProperty("workbookNoVisual").GetInt32(),
                    hotspots = report.GetProperty("hotspots").GetInt32(), unboundPositionNodes = report.GetProperty("unboundPositionNodes").GetInt32(),
                    unboundNodeKeys = unbound.Order(StringComparer.Ordinal).Take(60).ToList(), changed = report.GetProperty("changed").GetArrayLength(),
                };
            }
            if (Environment.GetEnvironmentVariable("EQ_U2AE_EVIDENCE_OUT") is { Length: > 0 } outFile)
                await File.WriteAllTextAsync(outFile, JsonSerializer.Serialize(new { scene = QcScene, version = 4, equipment = evidence },
                    new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true }));

            // An explicit request gets no defaults, so no alias mapping either (Repair-U2ad rule unchanged).
            var qc01 = qcs["QC01"];
            var someone = await db.PartPositions.AsNoTracking().Where(p => p.EquipmentId == qc01 && p.State == PositionStates.Active).Select(p => p.Id).FirstAsync();
            var explicitOutcome = await new SceneBindingAdmin(db, Clock).ValidateAsync(Actors.System("u2ae-test"), qc01,
                new ValidateBinding(v4, null, [new BindingNoVisual(someone, "Explicit note (U2ae test)")]), default);
            var explicitReport = JsonSerializer.SerializeToElement(explicitOutcome.Body, JsonOptions).GetProperty("report");
            Assert.False(explicitReport.GetProperty("defaultsApplied").GetBoolean());
            Assert.Equal(0, explicitReport.GetProperty("aliasMappings").GetInt32());
            db.ChangeTracker.Clear();

            // The button on another version applies no alias of its own (the list names version 4): QC01 back to version 3.
            var toV3 = await new SceneBindingAdmin(db, Clock).ValidateAsync(Actors.System("u2ae-test"), qc01, new ValidateBinding(v3, null, null), default);
            var toV3Report = JsonSerializer.SerializeToElement(toV3.Body, JsonOptions).GetProperty("report");
            Assert.Equal(0, toV3Report.GetProperty("aliasMappings").GetInt32());
        }
        finally { storage.Delete(recursive: true); }
    }
}
