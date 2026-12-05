using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Api.IntegrationTests.P10;
using Xunit;

using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2f;

/// <summary>
/// U2-C07 (D-388): the draft RTG workbench scene (revision 2.8) is registered with its source checksums, served through the protected
/// scene endpoints and bound to RTG equipment through the ordinary Admin model, template, instantiation and binding workflow. Each scene
/// binds only to its own equipment family; ES stays outside the scene types. Runs in its own disposable database.
/// </summary>
public sealed class RtgSceneTests(P10Database db) : IClassFixture<P10Database>
{
    private const string A = SceneTest.A;
    private const string QcScene = "cict-j526a-sts-scene";
    private static string Dir => P10Database.Ref(RtgModelReference.Directory);
    private static readonly SemaphoreSlim Gate = new(1, 1);

    private static JsonElement SourceRegister() =>
        JsonDocument.Parse(File.ReadAllText(Path.Combine(Dir, "checksums.json"))).RootElement.GetProperty("files").Clone();

    private string Copy(string name, Action<string>? edit = null)
    {
        var dir = Path.Combine(db.ScratchRoot, name);
        Directory.CreateDirectory(dir);
        foreach (var file in new[] { "manifest.json", "scene.glb", "checksums.json", "technical-specifications.json" })
            File.Copy(Path.Combine(Dir, file), Path.Combine(dir, file), true);
        edit?.Invoke(dir);
        return dir;
    }

    private async Task<SceneRegistrationReport> RegisterAsync(string dir, string source)
    {
        await using var ctx = db.NewContext();
        return await new SceneRegistrar(ctx, new SystemClock()).RegisterAsync(dir, source, "u2f3-test", default);
    }

    private async Task EnsureRegisteredAsync()
    {
        await Gate.WaitAsync();
        try
        {
            if (await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SceneModel WHERE Code = '{RtgModelReference.SceneCode}'") == 0)
                Assert.Equal("validated", (await RegisterAsync(Dir, RtgModelReference.Directory)).Status);
        }
        finally { Gate.Release(); }
    }

    [Fact]
    public async Task The_draft_RTG_scene_registers_with_its_source_checksums_and_model_scoped_specifications_and_QC_guards_stay()
    {
        db.RequireDb();
        await db.EnsurePromotedAsync();
        const string modelRows = $"SELECT COUNT(*) FROM eq.EquipmentModel WHERE Code = '{RtgModelReference.FamilyCode}'";

        // A technical sheet or manifest that differs from the workbench checksum register is refused before anything is stored.
        var sheet = Copy("rtg-sheet", dir => File.AppendAllText(Path.Combine(dir, "technical-specifications.json"), " "));
        await Assert.ThrowsAsync<ImportRefusedException>(() => RegisterAsync(sheet, "test/rtg-sheet"));
        var manifest = Copy("rtg-manifest", dir =>
        {
            var m = JsonNode.Parse(File.ReadAllText(Path.Combine(dir, "manifest.json")))!.AsObject();
            m["nodes"]![0]!["label"] = "Renamed";
            File.WriteAllText(Path.Combine(dir, "manifest.json"), m.ToJsonString());
        });
        await Assert.ThrowsAsync<ImportRefusedException>(() => RegisterAsync(manifest, "test/rtg-manifest"));

        await EnsureRegisteredAsync();
        Assert.Equal(1, await db.ScalarAsync(modelRows));
        var again = await RegisterAsync(Dir, RtgModelReference.Directory);
        Assert.Equal("noChange", again.Outcome);
        Assert.Equal("validated", again.Status);
        Assert.Equal(291, again.NodeKinds["position"]);
        Assert.Equal(9, again.NodeKinds["hotspot"]);
        Assert.Equal(15, again.NodeKinds["container"]);
        var register = SourceRegister();
        Assert.Equal(register.GetProperty("manifest.json").GetProperty("sha256").GetString(), again.ManifestSha256);
        Assert.Equal(1, await db.ScalarAsync($"""
            SELECT COUNT(*) FROM eq.SceneModelVersion v JOIN eq.SceneModel s ON s.Id = v.SceneModelId
            WHERE s.Code = '{RtgModelReference.SceneCode}' AND v.Version = 1 AND v.Status = 'validated'
              AND v.AssetSha256 = '{register.GetProperty("scene.glb").GetProperty("sha256").GetString()}'
              AND v.AssetBytes = {register.GetProperty("scene.glb").GetProperty("bytes").GetInt64()}
              AND v.ValidationReportJson LIKE '%provisional geometry%'
            """));
        // The RTG family is an RTG model that stays draft until Admin reviews its template.
        Assert.Equal(1, await db.ScalarAsync($"""
            SELECT COUNT(*) FROM eq.EquipmentModel m JOIN eq.EquipmentType t ON t.Id = m.EquipmentTypeId
            WHERE m.Code = '{RtgModelReference.FamilyCode}' AND t.Code = 'RTG'
            """));
        // 89 source-qualified observations scoped to the RTG model; no QC rail gauge or outreach and nothing assigned to equipment.
        const string observations = $"SELECT COUNT(*) FROM eq.ParameterObservation o JOIN eq.EquipmentModel m ON m.Id = o.EquipmentModelId WHERE m.Code = '{RtgModelReference.FamilyCode}'";
        Assert.Equal(89, await db.ScalarAsync(observations));
        Assert.Equal(0, await db.ScalarAsync(observations + " AND o.ParameterCode IN ('rail-gauge', 'outreach')"));
        Assert.Equal(89, await db.ScalarAsync(observations + " AND o.Verification = 'Draft model' AND o.Condition IS NOT NULL"));
        Assert.Equal(0, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.ParameterValue v JOIN eq.ParameterDefinition d ON d.Code = v.ParameterCode JOIN eq.EquipmentModel m ON m.Id = d.EquipmentModelId WHERE m.Code = '{RtgModelReference.FamilyCode}'"));

        // The QC height guards are unchanged: a J526A version whose overall height equals the 63 m total lift stays draft.
        var qc = Path.Combine(db.ScratchRoot, "qc-63m");
        Directory.CreateDirectory(qc);
        File.Copy(P10Database.Ref(P10Database.ModelDir + "/scene.glb"), Path.Combine(qc, "scene.glb"), true);
        var qcManifest = JsonNode.Parse(File.ReadAllText(P10Database.Ref(P10Database.ModelDir + "/manifest.json")))!.AsObject();
        qcManifest["version"] = 63;
        qcManifest["bounds"]!["max"]![1] = qcManifest["bounds"]!["min"]![1]!.GetValue<double>() + 63;
        File.WriteAllText(Path.Combine(qc, "manifest.json"), qcManifest.ToJsonString());
        var qcReport = await RegisterAsync(qc, "test/qc-63m");
        Assert.Equal("draft", qcReport.Status);
        Assert.Contains(qcReport.Errors, e => e.Contains("63 m total lift", StringComparison.Ordinal));
    }

    [Fact]
    public async Task RTG_equipment_binds_the_draft_scene_through_the_Admin_workflow_and_each_family_stays_on_its_own_type()
    {
        db.RequireDb();
        await db.EnsurePromotedAsync();
        await EnsureRegisteredAsync();
        var promotion = await db.PromoteAsync(Dir);
        Assert.Equal(["asset", "manifest"], promotion.Items.Select(i => i.Role).Order().ToArray());
        using var host = db.Host();
        var admin = new HttpApi(host.CreateClient(), await db.AddUserAsync(EqRoles.Admin));
        var versions = await admin.Ok(admin.Get($"{A}/admin/scene-models"));
        string VersionId(string code) => versions.EnumerateArray().Single(v => v.GetProperty("sceneModelCode").GetString() == code
            && v.GetProperty("version").GetInt32() == 1).GetProperty("id").GetString()!;
        var rtgVersion = VersionId(RtgModelReference.SceneCode);
        var qcVersion = VersionId(QcScene);

        // Template review: generate from the scene, mark the scene classifications applicable, confirm and activate.
        var family = await RtgFamilyAsync(admin);
        Assert.Equal("draft", family.GetProperty("status").GetString());
        var familyId = family.GetProperty("id").GetString()!;
        var generated = await admin.Ok(admin.Post($"{A}/admin/equipment-models/{familyId}/position-templates/generate-from-scene", new { sceneModelVersionId = rtgVersion }));
        Assert.Equal(291, generated.GetProperty("created").GetInt32());
        var classified = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(Dir, "manifest.json"))).RootElement.GetProperty("nodes").EnumerateArray()
            .Where(n => n.GetProperty("kind").GetString() is "position" or "hotspot").Select(n => n.GetProperty("classification").GetProperty("sub").GetString()!).ToHashSet();
        var applicability = await admin.Ok(admin.Get($"{A}/equipment-models/{familyId}/applicability"));
        await admin.Ok(admin.Put($"{A}/admin/equipment-models/{familyId}/applicability", new
        {
            version = applicability.GetProperty("model").GetProperty("version").GetString(),
            entries = applicability.GetProperty("entries").EnumerateArray().Where(e => classified.Contains(e.GetProperty("code").GetString()!))
                .Select(e => new { subDefinitionId = e.GetProperty("subDefinitionId").GetString(), state = "applicable", note = "Draft RTG scene classification", sourceReference = "RTG workbench revision 2.8" }),
        }));
        var templates = await admin.Ok(admin.Get($"{A}/admin/equipment-models/{familyId}/position-templates"));
        await admin.Ok(admin.Post($"{A}/admin/equipment-models/{familyId}/position-templates/confirm", new
        {
            templateIds = templates.GetProperty("templates").EnumerateArray().Select(t => t.GetProperty("id").GetString()),
        }));
        family = await RtgFamilyAsync(admin);
        await admin.Ok(admin.Post($"{A}/admin/equipment-models/{familyId}/activate", new { version = family.GetProperty("version").GetString(), reason = "Reviewed draft RTG template" }));

        var rtg02 = await AssociateAsync(admin, "RTG02", familyId);
        var rtg03 = await AssociateAsync(admin, "RTG03", familyId);
        // B1: a scene binds only through its own verified family and equipment type; ES is not a scene type.
        var crossed = await admin.Post($"{A}/admin/equipment/{rtg02}/scene-binding/validate", new { sceneModelVersionId = qcVersion });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, crossed.Status);
        Assert.Equal("model_not_verified", HttpApi.Code(crossed.Body));
        var qc01 = await db.EquipmentIdAsync("QC01");
        var reversed = await admin.Post($"{A}/admin/equipment/{qc01}/scene-binding/validate", new { sceneModelVersionId = rtgVersion });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, reversed.Status);
        Assert.Equal("model_not_verified", HttpApi.Code(reversed.Body));
        var es01 = await db.EquipmentIdAsync("ES01");
        var es = await admin.Post($"{A}/admin/equipment/{es01}/scene-binding/validate", new { sceneModelVersionId = rtgVersion });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, es.Status);
        Assert.Equal("scene_type_unavailable", HttpApi.Code(es.Body));

        foreach (var id in new[] { rtg02, rtg03 })
        {
            var report = await SceneTest.BindAsync(admin, id, rtgVersion);
            Assert.Equal(291, report.GetProperty("exactKeyProposals").GetInt32());
            Assert.Equal(9, report.GetProperty("hotspots").GetInt32());
            Assert.Equal(0, report.GetProperty("unboundPositionNodes").GetInt32());
        }

        var team = await db.AddUserAsync(EqRoles.EqTeam);
        var s2 = await admin.Ok(admin.Get($"{A}/equipment/{rtg02}/scene", team));
        var s3 = await admin.Ok(admin.Get($"{A}/equipment/{rtg03}/scene", team));
        foreach (var s in new[] { s2, s3 })
        {
            Assert.True(s.GetProperty("available").GetBoolean());
            Assert.Equal(RtgModelReference.SceneCode, s.GetProperty("modelCode").GetString());
            Assert.Equal(rtgVersion, s.GetProperty("sceneModelVersionId").GetString());
            Assert.True(s.GetProperty("issues").GetProperty("assetsPromoted").GetBoolean());
            Assert.Empty(s.GetProperty("issues").GetProperty("unboundActivePositionIds").EnumerateArray());
        }
        var e2 = SceneTest.Entries(s2); var e3 = SceneTest.Entries(s3);
        Assert.Equal(291, e2.Count);
        Assert.Equal(e2.Keys.Order(StringComparer.Ordinal), e3.Keys.Order(StringComparer.Ordinal));
        Assert.Empty(e2.Values.Intersect(e3.Values)); // same geometry, separate positions and history
        static IEnumerable<string> Markers(JsonElement s) => s.GetProperty("entries").EnumerateArray()
            .Where(e => e.GetProperty("subInstanceId").ValueKind == JsonValueKind.String).Select(e => e.GetProperty("subInstanceId").GetString()!);
        Assert.Equal(9, Markers(s2).Count());
        Assert.Empty(Markers(s2).Intersect(Markers(s3)));

        // Fleet and detail reads: bound RTGs offer 3D, unbound RTG and ES stay records-only.
        var fleet = await admin.Ok(admin.Get($"{A}/fleet", team));
        var items = fleet.GetProperty("groups").EnumerateArray().SelectMany(g => g.GetProperty("items").EnumerateArray())
            .ToDictionary(e => e.GetProperty("code").GetString()!, e => e.GetProperty("has3dView").GetBoolean());
        Assert.True(items["RTG02"]); Assert.True(items["RTG03"]);
        Assert.False(items["RTG04"]); Assert.False(items["ES01"]);
        var detail = await admin.Ok(admin.Get($"{A}/equipment/{rtg02}", team));
        Assert.True(detail.GetProperty("scene").GetProperty("available").GetBoolean());
        Assert.Equal(RtgModelReference.FamilyCode, detail.GetProperty("model").GetProperty("code").GetString());
        async Task<string> Reason(string code) => (await admin.Ok(admin.Get($"{A}/equipment/{await db.EquipmentIdAsync(code)}/scene", team))).GetProperty("reason").GetString()!;
        Assert.Equal("noVerifiedModel", await Reason("RTG04"));
        Assert.Equal("notAvailableStage1", await Reason("ES01"));

        // RTG technical sheet: the workbench values with their source and qualifier, no QC rail gauge or outreach.
        var tech = await admin.Ok(admin.Get($"{A}/equipment/{rtg02}/current-state/technical?scope=equipment", team));
        var parameters = tech.GetProperty("parameters").EnumerateArray().ToList();
        Assert.Equal(89, parameters.Count);
        Assert.DoesNotContain(parameters, p => p.GetProperty("code").GetString() is "rail-gauge" or "outreach");
        var rated = parameters.Single(p => p.GetProperty("label").GetString() == "Rated load under spreader");
        var observation = rated.GetProperty("observations")[0];
        Assert.Equal("M14", observation.GetProperty("drawingNumber").GetString());
        Assert.Equal(15, observation.GetProperty("pdfPage").GetInt32());
        var qcTech = await admin.Ok(admin.Get($"{A}/equipment/{qc01}/current-state/technical?scope=equipment", team));
        Assert.DoesNotContain(qcTech.GetProperty("parameters").EnumerateArray(), p => p.GetProperty("code").GetString()!.StartsWith("rtg-", StringComparison.Ordinal));

        // U2-C75: a part lists only its own mechanism's specifications (sub or main code), never the equipment-wide ones.
        async Task<List<string>> PartSpecs(object equipment)
        {
            var subs = (await admin.Ok(admin.Get($"{A}/equipment/{equipment}/hierarchy", team))).GetProperty("mains").EnumerateArray().SelectMany(m => m.GetProperty("subs").EnumerateArray());
            var codes = new List<string>();
            foreach (var part in subs.Select(s => s.GetProperty("positions").EnumerateArray().FirstOrDefault()).Where(p => p.ValueKind == JsonValueKind.Object))
            {
                var read = await admin.Ok(admin.Get($"{A}/equipment/{equipment}/current-state/technical?scope=part&targetId={part.GetProperty("id").GetString()}", team));
                codes.AddRange(read.GetProperty("parameters").EnumerateArray().Select(p => p.GetProperty("code").GetString()!));
            }
            return codes;
        }
        var rtgPartSpecs = await PartSpecs(rtg02);
        Assert.NotEmpty(rtgPartSpecs);
        Assert.DoesNotContain(rtgPartSpecs, c => c.StartsWith("rtg-equipment-", StringComparison.Ordinal));
        Assert.All(rtgPartSpecs, c => Assert.Contains(parameters, p => p.GetProperty("code").GetString() == c));
        Assert.Empty(await PartSpecs(qc01)); // QC specifications are all equipment-wide

        // Protected model files: checksum ETag and the unchanged draft manifest for Fleet readers, 401 anonymous, 403 without Fleet view.
        var register = SourceRegister();
        var management = await db.AddUserAsync(EqRoles.Management);
        var client = host.CreateClient();
        var asset = await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{rtgVersion}/asset", management);
        Assert.Equal(HttpStatusCode.OK, asset.StatusCode);
        Assert.Equal(register.GetProperty("scene.glb").GetProperty("sha256").GetString(), P10Database.Sha(await asset.Content.ReadAsByteArrayAsync()));
        Assert.Equal('"' + register.GetProperty("scene.glb").GetProperty("sha256").GetString() + '"', asset.Headers.ETag!.Tag);
        var manifestResponse = await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{rtgVersion}/manifest", management);
        var manifestBytes = await manifestResponse.Content.ReadAsByteArrayAsync();
        Assert.Equal(register.GetProperty("manifest.json").GetProperty("sha256").GetString(), P10Database.Sha(manifestBytes));
        Assert.Equal("draft", JsonDocument.Parse(manifestBytes).RootElement.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await SceneTest.RawAsync(client, $"{A}/scene-model-versions/{rtgVersion}/asset", null)).StatusCode);
        using var restricted = db.Host(realAccessMatrix: false);
        restricted.Overrides.Set(EqRoles.Management, EqFeatures.EqFleetView, false);
        Assert.Equal(HttpStatusCode.Forbidden, (await SceneTest.RawAsync(restricted.CreateClient(), $"{A}/scene-model-versions/{rtgVersion}/asset", management)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SceneTest.RawAsync(restricted.CreateClient(), $"{A}/scene-model-versions/{rtgVersion}/manifest", management)).StatusCode);
    }

    private static async Task<JsonElement> RtgFamilyAsync(HttpApi admin) =>
        (await admin.Ok(admin.Get($"{A}/equipment-models"))).EnumerateArray().Single(m => m.GetProperty("code").GetString() == RtgModelReference.FamilyCode);

    private async Task<string> AssociateAsync(HttpApi admin, string code, string familyId)
    {
        var id = (await db.EquipmentIdAsync(code)).ToString();
        var equipment = await admin.Ok(admin.Get($"{A}/admin/equipment/{id}"));
        await admin.Ok(admin.Post($"{A}/admin/equipment/{id}/model-association", new
        {
            version = equipment.GetProperty("version").GetString(), equipmentModelId = familyId, note = "Test: draft RTG scene association",
        }));
        var family = await RtgFamilyAsync(admin);
        await admin.Ok(admin.Post($"{A}/admin/equipment/{id}/instantiation", new { templateRevision = family.GetProperty("templateRevision").GetInt32(), includeUnknownSubDefinitionIds = Array.Empty<string>() }));
        var structure = await admin.Ok(admin.Get($"{A}/admin/equipment/{id}/structure"));
        var drafts = HttpApi.Positions(structure).Where(p => p.GetProperty("state").GetString() == "draft").Select(p => p.GetProperty("id").GetString()).ToList();
        Assert.Equal(291, drafts.Count);
        await admin.Ok(admin.Post($"{A}/admin/equipment/{id}/positions/confirm", new { positionIds = drafts }));
        return id;
    }
}
