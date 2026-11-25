using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Storage;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Api.IntegrationTests.P08;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.P10;

/// <summary>
/// P08's disposable database and protected store with the registered J526A version promoted to protected storage (P10). Equipment
/// bindings are made through the real Admin validate/activate API inside the tests.
/// </summary>
public class P10Database : P08Database
{
    public const string ModelDir = "artifacts/models/cict-j526a-sts-scene/1";
    private readonly SemaphoreSlim _gate = new(1, 1);
    private bool _promoted;
    public ScenePromotionReport? FirstPromotion { get; private set; }

    public async Task EnsurePromotedAsync()
    {
        await _gate.WaitAsync();
        try
        {
            if (_promoted) return;
            await using var ctx = NewContext();
            FirstPromotion = await new SceneAssetPromoter(ctx, new FileSystemFileStore(StorageRoot), new SystemClock()).PromoteAsync(Ref(ModelDir), ModelDir, "p10-test", default);
            _promoted = true;
        }
        finally { _gate.Release(); }
    }

    public async Task<ScenePromotionReport> PromoteAsync(string dir)
    {
        await using var ctx = NewContext();
        return await new SceneAssetPromoter(ctx, new FileSystemFileStore(StorageRoot), new SystemClock()).PromoteAsync(dir, "test/" + Path.GetFileName(dir), "p10-test", default);
    }

    public static string Sha(byte[] b) => Convert.ToHexStringLower(SHA256.HashData(b));
}

public static class SceneTest
{
    public const string A = Work.A;

    public static async Task<string> VersionIdAsync(HttpApi admin, int version = 1)
    {
        var list = await admin.Ok(admin.Get($"{A}/admin/scene-models"));
        // U2-C07: other families (the draft RTG scene) can be registered in the same database; P10 binds the J526A scene.
        return list.EnumerateArray().Single(v => v.GetProperty("version").GetInt32() == version
            && v.GetProperty("sceneModelCode").GetString() == "cict-j526a-sts-scene").GetProperty("id").GetString()!;
    }

    /// <summary>Admin validate + activate through the API; positions without a node become explicit noVisual entries (B3).</summary>
    public static async Task<JsonElement> BindAsync(HttpApi admin, string equipmentId, string versionId)
    {
        var v = await admin.Ok(admin.Post($"{A}/admin/equipment/{equipmentId}/scene-binding/validate", new { sceneModelVersionId = versionId }));
        var report = v.GetProperty("report");
        var unaccounted = report.GetProperty("unaccountedPositions").EnumerateArray().Select(x => x.GetString()!).ToList();
        if (unaccounted.Count > 0)
        {
            var structure = await admin.Ok(admin.Get($"{A}/admin/equipment/{equipmentId}/structure"));
            var noVisual = HttpApi.Positions(structure).Where(p => unaccounted.Contains(p.GetProperty("semanticKey").GetString()!))
                .Select(p => new { partPositionId = p.GetProperty("id").GetString(), note = "No scene node (P10 test)" }).ToList();
            v = await admin.Ok(admin.Post($"{A}/admin/equipment/{equipmentId}/scene-binding/validate", new { sceneModelVersionId = versionId, noVisual }));
            report = v.GetProperty("report");
        }
        Assert.True(report.GetProperty("ok").GetBoolean(), report.ToString());
        await admin.Ok(admin.Post($"{A}/admin/equipment/{equipmentId}/scene-binding/activate", new { bindingId = v.GetProperty("bindingId").GetString(), version = v.GetProperty("version").GetString() }));
        return report;
    }

    public static Dictionary<string, string> Entries(JsonElement scene) =>
        scene.GetProperty("entries").EnumerateArray().Where(e => e.GetProperty("partPositionId").ValueKind == JsonValueKind.String)
            .ToDictionary(e => e.GetProperty("nodeKey").GetString()!, e => e.GetProperty("partPositionId").GetString()!, StringComparer.Ordinal);

    public static async Task<HttpResponseMessage> RawAsync(HttpClient client, string path, TestUser? user, string? ifNoneMatch = null)
    {
        var req = Http.Req(HttpMethod.Get, path, user);
        if (ifNoneMatch is not null) req.Headers.IfNoneMatch.Add(new EntityTagHeaderValue(ifNoneMatch));
        return await client.SendAsync(req);
    }
}

public sealed class SceneViewerTests(P10Database db) : IClassFixture<P10Database>
{
    private const string A = SceneTest.A;

    private async Task<(EqFactory Host, HttpApi Admin)> StartAsync(bool realAccessMatrix = true)
    {
        db.RequireDb();
        await db.EnsurePromotedAsync();
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var host = db.Host(realAccessMatrix);
        return (host, new HttpApi(host.CreateClient(), admin));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_stale_draft_cannot_supersede_the_active_binding_after_the_association_is_removed_or_changed(bool changeFamily)
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        var versionId = await SceneTest.VersionIdAsync(admin);
        var family = await admin.FamilyAsync();
        var equipment = await admin.CreateEquipmentAsync(changeFamily ? "SYN-R04-CHANGE" : "SYN-R04-REMOVE");
        await admin.AssociateAndInstantiateAsync(equipment, family);
        var equipmentId = equipment.GetProperty("id").GetGuid();
        var scene = $"{A}/equipment/{equipmentId}/scene";
        var path = $"{A}/admin/equipment/{equipmentId}";
        await SceneTest.BindAsync(admin, equipmentId.ToString(), versionId);
        var baseline = await admin.Ok(admin.Get(scene));
        var baselineId = baseline.GetProperty("bindingId").GetGuid();
        var draft = await admin.Ok(admin.Post($"{path}/scene-binding/validate", new { sceneModelVersionId = versionId }));
        Assert.True(draft.GetProperty("report").GetProperty("ok").GetBoolean());
        var draftId = draft.GetProperty("bindingId").GetGuid();
        var body = new { bindingId = draftId, version = draft.GetProperty("version").GetString() };
        var before = await admin.Ok(admin.Get(path));
        var version = before.GetProperty("version").GetString();
        var key = Guid.NewGuid();
        var activate = $"{path}/scene-binding/activate";
        Guid? alternate = null;

        if (changeFamily)
        {
            await using var ctx = db.NewContext();
            var equipmentType = await ctx.Equipment.Where(e => e.Id == equipmentId).Select(e => e.EquipmentTypeId).SingleAsync();
            alternate = Guid.NewGuid();
            ctx.EquipmentModels.Add(new EquipmentModel
            {
                Id = alternate.Value, EquipmentTypeId = equipmentType, Code = "SYN-R04-ALT", Name = "Synthetic alternate family",
                Origin = DataOrigins.Admin, Status = ModelStatuses.Active,
            });
            await ctx.SaveChangesAsync();
            await admin.Ok(admin.Post($"{path}/model-association", new { equipmentModelId = alternate, note = "Fixture family change", version }));
        }
        else
        {
            // Hold the association writer's row lock while activation starts. The activation must read the committed association.
            await using var con = new SqlConnection(db.Connection);
            await con.OpenAsync();
            using var tx = con.BeginTransaction();
            using var cmd = con.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "UPDATE eq.Equipment SET EquipmentModelId = NULL, ModelAssociationState = 'unassigned' WHERE Id = @id";
            cmd.Parameters.AddWithValue("@id", equipmentId);
            Assert.Equal(1, await cmd.ExecuteNonQueryAsync());
            var waiting = admin.Post(activate, body, key);
            await Task.Delay(150);
            Assert.False(waiting.IsCompleted);
            await tx.CommitAsync();
            var released = await waiting;
            Assert.Equal((HttpStatusCode.UnprocessableEntity, "model_not_verified"), (released.Status, HttpApi.Code(released.Body)));
        }

        var refused = await admin.Post(activate, body, key);
        Assert.Equal((HttpStatusCode.UnprocessableEntity, "model_not_verified"), (refused.Status, HttpApi.Code(refused.Body)));
        var bindings = await admin.Ok(admin.Get($"{path}/scene-binding"));
        Assert.Contains(bindings.EnumerateArray(), b => b.GetProperty("id").GetGuid() == baselineId && b.GetProperty("status").GetString() == "active");
        Assert.Contains(bindings.EnumerateArray(), b => b.GetProperty("id").GetGuid() == draftId && b.GetProperty("status").GetString() == "draft"
            && b.GetProperty("version").GetString() == body.version);
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'scene.binding.activate' AND EntityId = '{draftId}'"));

        var current = await admin.Ok(admin.Get(path));
        await admin.Ok(admin.Post($"{path}/model-association", new
        {
            equipmentModelId = family.GetProperty("id").GetGuid(), note = "Restore reviewed fixture family",
            version = current.GetProperty("version").GetString(),
        }));
        var results = await Task.WhenAll(admin.Post(activate, body, key), admin.Post(activate, body, key));
        Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.Status));
        Assert.Single(results, r => r.Raw.Headers.Contains("Idempotent-Replayed"));
        Assert.Equal(baselineId, results[0].Body.GetProperty("superseded").GetGuid());
        Assert.Equal(SceneTest.Entries(baseline), SceneTest.Entries(await admin.Ok(admin.Get(scene))));
    }

    [Fact]
    public async Task Workbook_groups_read_current_records_at_this_equipment_positions_only()
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        var management = await db.AddUserAsync(EqRoles.Management);
        var team = await db.AddUserAsync(EqRoles.EqTeam);
        var writer = new Work(db, host, new HttpApi(host.CreateClient(), team));
        var qc1 = await db.EquipmentIdAsync("QC01");
        var qc2 = await db.EquipmentIdAsync("QC02");
        var rtg = await db.EquipmentIdAsync("RTG01");
        const string groupId = "s-trolley-trolley-trolley-wheel";
        const string key = "trolley.wheel.ls-b.1";
        static IEnumerable<JsonElement> Leaves(JsonElement branch) =>
            branch.GetProperty("items").EnumerateArray().Concat(branch.GetProperty("groups").EnumerateArray().SelectMany(Leaves));
        async Task<JsonElement[]> ReadWorkbook(Guid equipment) =>
            (await admin.Ok(admin.Get($"{A}/equipment/{equipment}/hierarchy", management))).GetProperty("workbook").EnumerateArray().ToArray();
        var book1 = await ReadWorkbook(qc1);
        var book2 = await ReadWorkbook(qc2);
        Assert.Equal(new[] { "m-trolley", "m-mhouse", "m-gantry", "m-boom-apex", "m-systems" },
            book1.Select(g => g.GetProperty("id").GetString()));
        var items = book1.SelectMany(Leaves).ToArray();
        Assert.Equal(400, items.Count(p => p.GetProperty("excel").GetBoolean()));
        Assert.Equal(118, items.Count(p => p.GetProperty("major").GetBoolean()));
        Assert.Contains(items, p => p.GetProperty("excel").GetBoolean() && p.GetProperty("positionId").ValueKind == JsonValueKind.Null);
        var p1 = items.Single(p => p.GetProperty("key").GetString() == key).GetProperty("positionId").GetGuid();
        var p2 = book2.SelectMany(Leaves).Single(p => p.GetProperty("key").GetString() == key).GetProperty("positionId").GetGuid();
        Assert.NotEqual(p1, p2);

        var inGroup = await writer.CreateJobAsync(qc1, target: new { level = "part", partPositionId = p1 }, title: "Synthetic workbook wheel work");
        var other = await writer.CreateJobAsync(qc2, target: new { level = "part", partPositionId = p2 }, title: "Synthetic other crane wheel work");
        var outside = await writer.CreateJobAsync(qc1, title: "Synthetic other scope work");
        foreach (var tab in new[] { "spare-parts", "special", "technical" })
        {
            var current = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/current-state/{tab}?scope=group&targetId={groupId}", management));
            Assert.Equal(qc1, current.GetProperty("equipmentId").GetGuid());
            Assert.Equal("group", current.GetProperty("scope").GetString());
            Assert.Equal(groupId, current.GetProperty("targetId").GetString());
            Assert.DoesNotContain("installationEvents", current.GetRawText(), StringComparison.Ordinal);
            if (tab == "special")
            {
                var ids = current.GetProperty("jobs").EnumerateArray().Select(p => p.GetProperty("id").GetGuid()).ToArray();
                Assert.Contains(inGroup.GetProperty("id").GetGuid(), ids);
                Assert.DoesNotContain(other.GetProperty("id").GetGuid(), ids);
                Assert.DoesNotContain(outside.GetProperty("id").GetGuid(), ids);
            }
            if (tab == "technical")
            {
                var ids = current.GetProperty("componentPositions").EnumerateArray().Select(p => p.GetProperty("id").GetGuid()).ToArray();
                Assert.Contains(p1, ids);
                Assert.DoesNotContain(p2, ids);
            }
        }
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.Get($"{A}/equipment/{rtg}/current-state/technical?scope=group&targetId={groupId}", management)).Status);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await admin.Get($"{A}/equipment/{qc1}/current-state/technical?scope=group&targetId={p2}", management)).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SceneTest.RawAsync(host.CreateClient(), $"{A}/equipment/{qc1}/current-state/technical?scope=group&targetId={groupId}", null)).StatusCode);
    }

    [Fact]
    public async Task Promotion_is_bound_to_the_registered_checksums_repeatable_and_served_only_through_the_fleet_policy()
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        Assert.NotNull(db.FirstPromotion);
        Assert.Equal(["asset", "manifest"], db.FirstPromotion!.Items.Select(i => i.Role).ToArray());
        var again = await db.PromoteAsync(P10Database.Ref(P10Database.ModelDir));
        Assert.Equal("noChange", again.Outcome);
        Assert.All(again.Items, i => Assert.Equal("unchanged", i.Outcome));

        // A GLB that differs from the registered checksum is never promoted (no silent model substitution).
        var tampered = Path.Combine(db.ScratchRoot, "tampered");
        Directory.CreateDirectory(tampered);
        File.Copy(P10Database.Ref(P10Database.ModelDir + "/manifest.json"), Path.Combine(tampered, "manifest.json"), true);
        var glb = await File.ReadAllBytesAsync(P10Database.Ref(P10Database.ModelDir + "/scene.glb"));
        var altered = (byte[])glb.Clone(); altered[^1] ^= 0x20;
        await File.WriteAllBytesAsync(Path.Combine(tampered, "scene.glb"), altered);
        await Assert.ThrowsAsync<ImportRefusedException>(() => db.PromoteAsync(tampered));

        var versionId = await SceneTest.VersionIdAsync(admin);
        var management = await db.AddUserAsync(EqRoles.Management);
        var client = host.CreateClient();
        var asset = await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{versionId}/asset", management);
        Assert.Equal(HttpStatusCode.OK, asset.StatusCode);
        Assert.Equal("model/gltf-binary", asset.Content.Headers.ContentType?.MediaType);
        var bytes = await asset.Content.ReadAsByteArrayAsync();
        Assert.Equal(P10Database.Sha(glb), P10Database.Sha(bytes));
        var etag = asset.Headers.ETag!.Tag;
        Assert.Equal('"' + P10Database.Sha(glb) + '"', etag);
        Assert.Contains("private", asset.Headers.CacheControl!.ToString(), StringComparison.Ordinal);
        Assert.Contains("no-cache", asset.Headers.CacheControl!.ToString(), StringComparison.Ordinal);
        var revalidated = await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{versionId}/asset", management, etag);
        Assert.Equal(HttpStatusCode.NotModified, revalidated.StatusCode);
        Assert.Empty(await revalidated.Content.ReadAsByteArrayAsync());
        var manifest = await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{versionId}/manifest", management);
        Assert.Equal(HttpStatusCode.OK, manifest.StatusCode);
        Assert.Equal(1, JsonDocument.Parse(await manifest.Content.ReadAsStringAsync()).RootElement.GetProperty("version").GetInt32());

        // D-336: the SPA document allows page-created blob: URLs for the loader's embedded GLB images, and no other origin.
        var shell = await client.SendAsync(Http.Req(HttpMethod.Get, "/eq-maintenance/eq/fleet", management, accept: "text/html"));
        var csp = shell.Headers.GetValues("Content-Security-Policy").Single();
        Assert.Contains("connect-src 'self' blob:;", csp, StringComparison.Ordinal);
        Assert.DoesNotContain("http", csp, StringComparison.OrdinalIgnoreCase);

        // FILE01: unauthenticated, wrong feature, guessed ids and static paths never serve model bytes.
        Assert.Equal(HttpStatusCode.Unauthorized, (await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{versionId}/asset", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{versionId}/asset", null, etag)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{Guid.NewGuid()}/asset", management)).StatusCode);
        var stored = db.StoredFiles().Where(f => f.StartsWith("sources/", StringComparison.Ordinal)).ToList();
        Assert.Contains(stored, f => f.EndsWith(P10Database.Sha(glb), StringComparison.Ordinal));
        foreach (var path in new[] { "/eq-maintenance/models/cict-j526a-sts-scene/1/scene.glb", "/eq-maintenance/scene.glb", "/eq-maintenance/sources/" + P10Database.Sha(glb)[..2] + "/" + P10Database.Sha(glb), "/eq-maintenance/assets/scene.glb" })
        {
            var res = await SceneTest.RawAsync(client, path, management);
            Assert.NotEqual("model/gltf-binary", res.Content.Headers.ContentType?.MediaType);
        }
        using (var restricted = db.Host(realAccessMatrix: false))
        {
            restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqFleetView, false);
            var rc = restricted.CreateClient();
            Assert.Equal(HttpStatusCode.Forbidden, (await SceneTest.RawAsync(rc, $"{A}/scene-model-versions/{versionId}/asset", management)).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await SceneTest.RawAsync(rc, $"{A}/scene-model-versions/{versionId}/manifest", management)).StatusCode);
        }
    }

    [Fact]
    public async Task Each_QC_resolves_shared_node_keys_to_its_own_positions_and_other_equipment_gets_an_honest_reason()
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        var versionId = await SceneTest.VersionIdAsync(admin);
        var qc1 = (await db.EquipmentIdAsync("QC01")).ToString();
        var qc2 = (await db.EquipmentIdAsync("QC02")).ToString();
        foreach (var id in new[] { qc1, qc2 })
        {
            var current = await admin.Get($"{A}/equipment/{id}/scene");
            if (current.Body.GetProperty("available").GetBoolean()) continue; // another test of this class bound it already
            var report = await SceneTest.BindAsync(admin, id, versionId);
            Assert.True(report.GetProperty("exactKeyProposals").GetInt32() >= 387);
        }
        var team = await db.AddUserAsync(EqRoles.EqTeam);
        var s1 = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/scene", team));
        var s2 = await admin.Ok(admin.Get($"{A}/equipment/{qc2}/scene", team));
        Assert.True(s1.GetProperty("available").GetBoolean());
        Assert.Equal(versionId, s1.GetProperty("sceneModelVersionId").GetString());
        Assert.Equal(1, s1.GetProperty("version").GetInt32());
        Assert.True(s1.GetProperty("issues").GetProperty("assetsPromoted").GetBoolean());
        Assert.Empty(s1.GetProperty("issues").GetProperty("unboundActivePositionIds").EnumerateArray());
        var e1 = SceneTest.Entries(s1); var e2 = SceneTest.Entries(s2);
        Assert.Equal(e1.Keys.Order(StringComparer.Ordinal), e2.Keys.Order(StringComparer.Ordinal));
        Assert.Empty(e1.Values.Intersect(e2.Values)); // HIS01/B8: same geometry, distinct identities
        var tree1 = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/hierarchy", team));
        var ids1 = tree1.GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray()).SelectMany(s => s.GetProperty("positions").EnumerateArray())
            .ToDictionary(p => p.GetProperty("id").GetString()!, p => p.GetProperty("semanticKey").GetString()!);
        Assert.All(e1, kv => Assert.Equal(kv.Key, ids1[kv.Value])); // exact key binding only (B2)
        Assert.Contains(s1.GetProperty("entries").EnumerateArray(), e => e.GetProperty("subInstanceId").ValueKind == JsonValueKind.String); // hotspots bind to sub instances

        // VIS07: unassociated equipment stays records-only. ES is outside the supported scene types.
        async Task<string> Reason(string code) => (await admin.Ok(admin.Get($"{A}/equipment/{await db.EquipmentIdAsync(code)}/scene", team))).GetProperty("reason").GetString()!;
        Assert.Equal("noVerifiedModel", await Reason("RTG01"));
        Assert.Equal("notAvailableStage1", await Reason("ES01"));
        Assert.Equal("noVerifiedModel", await Reason("QC03"));
        var family = await admin.FamilyAsync();
        var fresh = await admin.CreateEquipmentAsync("SYN-P10-UNBOUND");
        await admin.AssociateAndInstantiateAsync(fresh, family);
        var unbound = await admin.Ok(admin.Get($"{A}/equipment/{fresh.GetProperty("id").GetString()}/scene", team));
        Assert.False(unbound.GetProperty("available").GetBoolean());
        Assert.Equal("noActiveBinding", unbound.GetProperty("reason").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await admin.Get($"{A}/equipment/{Guid.NewGuid()}/scene", team)).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SceneTest.RawAsync(host.CreateClient(), $"{A}/equipment/{qc1}/scene", null)).StatusCode);
        var detail = await admin.Ok(admin.Get($"{A}/equipment/{qc1}", team));
        Assert.True(detail.GetProperty("scene").GetProperty("available").GetBoolean());
        Assert.DoesNotContain("P10", detail.GetProperty("scene").GetProperty("reason").GetString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_completed_replacement_changes_only_that_equipment_position_and_never_the_binding()
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        var versionId = await SceneTest.VersionIdAsync(admin);
        var qc1 = await db.EquipmentIdAsync("QC01"); var qc2 = await db.EquipmentIdAsync("QC02");
        foreach (var id in new[] { qc1, qc2 })
            if (!(await admin.Ok(admin.Get($"{A}/equipment/{id}/scene"))).GetProperty("available").GetBoolean()) await SceneTest.BindAsync(admin, id.ToString(), versionId);
        var before = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/scene"));
        var p = await db.Next("QC01");
        var team = await db.AddUserAsync(EqRoles.EqTeam);
        var w = new Work(db, host, new HttpApi(host.CreateClient(), team));
        var job = await w.CreateJobAsync(qc1, target: new { level = "part", partPositionId = p.Id }, title: "P10 synthetic motor replacement");
        await w.CompletedAsync(job, Work.DaysAgo(1), Work.Line(p.Id, Work.DaysAgo(1), item: "P10 synthetic replacement motor", serial: "P10-SERIAL-1"));

        var after = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/scene"));
        Assert.Equal(before.GetProperty("bindingId").GetString(), after.GetProperty("bindingId").GetString()); // B7
        Assert.Equal(SceneTest.Entries(before), SceneTest.Entries(after));
        var node = SceneTest.Entries(after).Single(kv => kv.Value == p.Id.ToString()).Key;
        Assert.Equal(p.Key, node);
        JsonElement Find(JsonElement tree, string key) => tree.GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray()).SelectMany(s => s.GetProperty("positions").EnumerateArray()).Single(x => x.GetProperty("semanticKey").GetString() == key);
        var t1 = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/hierarchy"));
        var t2 = await admin.Ok(admin.Get($"{A}/equipment/{qc2}/hierarchy"));
        Assert.Equal("P10 synthetic replacement motor", Find(t1, node).GetProperty("current").GetProperty("summary").GetString());
        Assert.True(Find(t2, node).GetProperty("current").GetProperty("unknown").GetBoolean()); // the same visual motor on QC02 is untouched
        var tech = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/current-state/technical?scope=part&targetId={p.Id}"));
        Assert.Equal("P10-SERIAL-1", tech.GetProperty("currentInstallations")[0].GetProperty("serialNumber").GetString());
        var other = await admin.Ok(admin.Get($"{A}/equipment/{qc2}/current-state/technical?scope=part&targetId={Find(t2, node).GetProperty("id").GetString()}"));
        Assert.Empty(other.GetProperty("currentInstallations").EnumerateArray());
        // Exact-position scoped history for QC01 holds the job; QC02's same node key has none (HIS01, HIS02 via Open in Jobs).
        var h1 = await admin.Ok(admin.Get($"{A}/equipment/{qc1}/history?scope=part&targetId={p.Id}"));
        var h2 = await admin.Ok(admin.Get($"{A}/equipment/{qc2}/history?scope=part&targetId={Find(t2, node).GetProperty("id").GetString()}"));
        Assert.Contains(Work.Id(job), h1.ToString(), StringComparison.Ordinal);
        Assert.DoesNotContain(Work.Id(job), h2.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_missing_or_damaged_stored_model_is_reported_unavailable_without_a_path()
    {
        var (host, admin) = await StartAsync();
        using var hostScope = host;
        var versionId = await SceneTest.VersionIdAsync(admin);
        var manifestBytes = await File.ReadAllBytesAsync(P10Database.Ref(P10Database.ModelDir + "/manifest.json"));
        var sha = P10Database.Sha(manifestBytes);
        var file = Path.Combine(db.StorageRoot, "sources", sha[..2], sha);
        var original = await File.ReadAllBytesAsync(file);
        try
        {
            await File.WriteAllBytesAsync(file, [.. original.Take(original.Length / 2)]);
            var damaged = await admin.Get($"{A}/scene-model-versions/{versionId}/manifest");
            Assert.Equal(HttpStatusCode.NotFound, damaged.Status);
            Assert.Equal("file_unavailable", HttpApi.Code(damaged.Body));
            File.Delete(file);
            var missing = await admin.Get($"{A}/scene-model-versions/{versionId}/manifest");
            Assert.Equal("file_unavailable", HttpApi.Code(missing.Body));
            Assert.DoesNotContain(db.StorageRoot, missing.Body.ToString(), StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("sources/", missing.Body.ToString(), StringComparison.Ordinal);
        }
        finally { await File.WriteAllBytesAsync(file, original); }
        Assert.Equal(HttpStatusCode.OK, (await admin.Get($"{A}/scene-model-versions/{versionId}/manifest")).Status);
    }
}

/// <summary>VIS05 in its own database: registering further versions must not disturb the other P10 tests.</summary>
public sealed class SceneVersionTests(P10Database db) : IClassFixture<P10Database>
{
    private const string A = SceneTest.A;

    private string VersionDir(string name, Action<JsonObject> edit, Func<byte[], byte[]>? glbEdit = null)
    {
        var dir = Path.Combine(db.ScratchRoot, name);
        Directory.CreateDirectory(dir);
        var glb = File.ReadAllBytes(P10Database.Ref(P10Database.ModelDir + "/scene.glb"));
        if (glbEdit is not null) glb = glbEdit(glb);
        File.WriteAllBytes(Path.Combine(dir, "scene.glb"), glb);
        var m = JsonNode.Parse(File.ReadAllText(P10Database.Ref(P10Database.ModelDir + "/manifest.json")))!.AsObject();
        m["asset"]!["sha256"] = P10Database.Sha(glb); m["asset"]!["bytes"] = glb.LongLength;
        edit(m);
        File.WriteAllText(Path.Combine(dir, "manifest.json"), m.ToJsonString());
        return dir;
    }

    [Fact]
    public async Task Reordered_nodes_in_a_new_version_keep_every_position_identity_and_a_renamed_node_cannot_be_bound()
    {
        db.RequireDb();
        await db.EnsurePromotedAsync();
        using var host = db.Host();
        var admin = new HttpApi(host.CreateClient(), await db.AddUserAsync(EqRoles.Admin));
        var family = await admin.FamilyAsync();
        var created = await admin.CreateEquipmentAsync("SYN-P10-VIS05");
        await admin.AssociateAndInstantiateAsync(created, family);
        var id = created.GetProperty("id").GetString()!;
        var v1 = await SceneTest.VersionIdAsync(admin);
        await SceneTest.BindAsync(admin, id, v1);
        var first = await admin.Ok(admin.Get($"{A}/equipment/{id}/scene"));

        // Version 2: identical geometry, node array reversed (a reorder). Registration validates it; nothing is rebound automatically.
        var v2Dir = VersionDir("v2", m => { m["version"] = 2; var nodes = m["nodes"]!.AsArray(); var copy = nodes.Select(n => n!.DeepClone()).Reverse().ToList(); nodes.Clear(); foreach (var n in copy) nodes.Add(n); });
        await using (var ctx = db.NewContext())
        {
            var reg = await new SceneRegistrar(ctx, new SystemClock()).RegisterAsync(v2Dir, "test/v2", "p10-test", default);
            Assert.Equal("validated", reg.Status);
        }
        await db.PromoteAsync(v2Dir);
        var stillV1 = await admin.Ok(admin.Get($"{A}/equipment/{id}/scene"));
        Assert.Equal(1, stillV1.GetProperty("version").GetInt32());
        Assert.Equal(2, stillV1.GetProperty("issues").GetProperty("newerVersion").GetProperty("version").GetInt32());
        var v2 = await SceneTest.VersionIdAsync(admin, 2);
        var report = await SceneTest.BindAsync(admin, id, v2);
        Assert.Empty(report.GetProperty("orphans").EnumerateArray());
        Assert.Empty(report.GetProperty("changed").EnumerateArray());
        var second = await admin.Ok(admin.Get($"{A}/equipment/{id}/scene"));
        Assert.Equal(2, second.GetProperty("version").GetInt32());
        Assert.Equal(SceneTest.Entries(first), SceneTest.Entries(second)); // same node key -> same position, regardless of order
        Assert.Equal(HttpStatusCode.OK, (await admin.Get($"{A}/scene-model-versions/{v2}/manifest")).Status);

        // Version 3 renames one position key in the manifest only: the GLB still carries the old key, so registration keeps it a
        // draft with errors and no equipment can be bound to it (no fuzzy rename).
        var victim = SceneTest.Entries(first).Keys.First(k => k.StartsWith("hoist.", StringComparison.Ordinal));
        var v3Dir = VersionDir("v3", m => { m["version"] = 3; foreach (var n in m["nodes"]!.AsArray()) if ((string?)n!["key"] == victim) n["key"] = victim + "-renamed"; });
        await using (var ctx = db.NewContext())
        {
            var reg = await new SceneRegistrar(ctx, new SystemClock()).RegisterAsync(v3Dir, "test/v3", "p10-test", default);
            Assert.Equal("draft", reg.Status);
            Assert.NotEmpty(reg.Errors);
        }
        var list = await admin.Ok(admin.Get($"{A}/admin/scene-models"));
        var v3 = list.EnumerateArray().Single(v => v.GetProperty("version").GetInt32() == 3).GetProperty("id").GetString();
        var refused = await admin.Post($"{A}/admin/equipment/{id}/scene-binding/validate", new { sceneModelVersionId = v3 });
        Assert.Equal((HttpStatusCode)422, refused.Status);
        Assert.Equal("scene_not_validated", HttpApi.Code(refused.Body));
        Assert.Equal(HttpStatusCode.NotFound, (await admin.Get($"{A}/scene-model-versions/{v3}/asset")).Status);
        Assert.Equal(SceneTest.Entries(second), SceneTest.Entries(await admin.Ok(admin.Get($"{A}/equipment/{id}/scene"))));
    }
}
