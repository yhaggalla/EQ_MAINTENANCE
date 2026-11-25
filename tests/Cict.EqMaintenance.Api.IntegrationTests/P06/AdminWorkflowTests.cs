using System.Net;
using System.Text.Json;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fleet;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.P06;

/// <summary>
/// Admin workflows against the real disposable SQL Server database through the real host pipeline (feature policies, CSRF/Origin,
/// strict bodies, idempotency): S01, S10, S14; ADM01-ADM06, SRC04-SRC06, SP01, AM05 (initialization part).
/// </summary>
public class AdminWorkflowTests(P06Database db) : IClassFixture<P06Database>
{
    private const string A = "/eq-maintenance/api/v1";

    private async Task<(EqFactory Factory, Api Api)> AdminAsync()
    {
        var admin = await db.AddUserAsync(EqRoles.Admin);
        var factory = db.Factory();
        return (factory, new Api(factory.CreateClient(), admin));
    }

    [Fact]
    public async Task Only_Admin_can_write_and_read_Admin_configuration_while_reference_reads_follow_the_tab_features()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var management = await db.AddUserAsync(EqRoles.Management);
        var eqTeam = await db.AddUserAsync(EqRoles.EqTeam);
        var facTeam = await db.AddUserAsync(EqRoles.FacTeam);
        var typeId = await api.TypeIdAsync("QC");
        foreach (var user in new[] { management, eqTeam, facTeam })
        {
            var (status, body, _) = await api.Post($"{A}/admin/equipment", new { code = "DENY-" + user.Subject.ToString("N")[..4], equipmentTypeId = typeId, initialStatus = "readyForOps" }, asUser: user);
            Assert.Equal(HttpStatusCode.Forbidden, status);
            Assert.Equal("forbidden_role", Api.Code(body));
            Assert.Equal(HttpStatusCode.Forbidden, (await api.Get($"{A}/admin/equipment", user)).Status);
            Assert.Equal(HttpStatusCode.Forbidden, (await api.Put($"{A}/admin/access", new { version = 1, changes = Array.Empty<object>() }, user)).Status);
            Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/catalog/mechanisms", user)).Status); // read through eq.fleet.view / eq.jobs.view
        }
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment WHERE Code LIKE 'DENY-%'"));
        Assert.Equal(HttpStatusCode.OK, (await api.Get($"{A}/admin/equipment")).Status);
    }

    [Fact]
    public async Task Catalogue_reads_show_the_approved_codes_and_reserved_or_unassigned_codes_are_refused()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var cat = await api.Ok(api.Get($"{A}/catalog/mechanisms"));
        Assert.Equal(16, cat.GetProperty("counts").GetProperty("referenceMain").GetInt32());
        Assert.Equal(43, cat.GetProperty("counts").GetProperty("referenceSub").GetInt32());
        Assert.Equal(41, cat.GetProperty("counts").GetProperty("referenceActiveSub").GetInt32());
        Assert.Equal(["10"], cat.GetProperty("unassignedMainCodes").EnumerateArray().Select(x => x.GetString()));
        var subs = cat.GetProperty("subs").EnumerateArray().ToList();
        Assert.Equal(JsonValueKind.String, subs[0].GetProperty("code").ValueKind);
        Assert.Equal("Spreader", subs.Single(s => s.GetProperty("code").GetString() == "061").GetProperty("name").GetString());

        var (s1, b1, _) = await api.Post($"{A}/admin/catalog/main-mechanisms", new { code = "10", name = "Invented" });
        Assert.Equal((HttpStatusCode)422, s1); Assert.Equal("code_unassigned_reserved", Api.Code(b1));
        var (s2, b2, _) = await api.Post($"{A}/admin/catalog/main-mechanisms", new { code = "01", name = "Duplicate" });
        Assert.Equal(HttpStatusCode.Conflict, s2); Assert.Equal("duplicate_code", Api.Code(b2));
        var (s3, b3, _) = await api.Post($"{A}/admin/catalog/main-mechanisms", new { code = "00", name = "Zero" });
        Assert.Equal((HttpStatusCode)422, s3); Assert.Equal("validation_failed", Api.Code(b3));

        var reserved = subs.Single(s => s.GetProperty("code").GetString() == "048");
        var (s4, b4, _) = await api.Put($"{A}/admin/catalog/sub-mechanisms/{reserved.GetProperty("id").GetString()}", new { version = reserved.GetProperty("version").GetString(), name = "Guessed", description = "x" });
        Assert.Equal((HttpStatusCode)422, s4); Assert.Equal("reserved_definition", Api.Code(b4));
        var s061 = subs.Single(s => s.GetProperty("code").GetString() == "061");
        var (s5, b5, _) = await api.Put($"{A}/admin/catalog/sub-mechanisms/{s061.GetProperty("id").GetString()}", new { version = s061.GetProperty("version").GetString(), name = "Lifting frame", description = "x" });
        Assert.Equal(HttpStatusCode.Conflict, s5); Assert.Equal("approved_name_locked", Api.Code(b5));

        // Reserved definitions cannot be used for templates or instances.
        var family = await api.FamilyAsync();
        var (s6, b6, _) = await api.Post($"{A}/admin/equipment-models/{family.GetProperty("id").GetString()}/position-templates",
            new { semanticKey = "spreader.reserved.test", subDefinitionId = reserved.GetProperty("id").GetString(), displayName = "Reserved test" });
        Assert.Equal((HttpStatusCode)422, s6); Assert.Equal("reserved_definition", Api.Code(b6));
        var qc = await api.CreateEquipmentAsync("RES-QC-01");
        var (s7, b7, _) = await api.Post($"{A}/admin/equipment/{qc.GetProperty("id").GetString()}/mechanism-instances", new { subDefinitionId = reserved.GetProperty("id").GetString() });
        Assert.Equal((HttpStatusCode)422, s7); Assert.Equal("reserved_definition", Api.Code(b7));

        // An Admin-added definition uses a new code and never counts toward the reference totals.
        var added = await api.Ok(api.Post($"{A}/admin/catalog/main-mechanisms", new { code = "18", name = "Test main (synthetic)" }));
        await api.Ok(api.Post($"{A}/admin/catalog/sub-mechanisms", new { code = "181", mainDefinitionId = added.GetProperty("id").GetString(), name = "Test sub", description = "synthetic" }));
        var (s8, b8, _) = await api.Post($"{A}/admin/catalog/sub-mechanisms", new { code = "191", mainDefinitionId = added.GetProperty("id").GetString(), name = "Wrong parent", description = "x" });
        Assert.Equal((HttpStatusCode)422, s8); Assert.Equal("validation_failed", Api.Code(b8));
        cat = await api.Ok(api.Get($"{A}/catalog/mechanisms"));
        Assert.Equal(16, cat.GetProperty("counts").GetProperty("referenceMain").GetInt32());
        Assert.Equal(43, cat.GetProperty("counts").GetProperty("referenceSub").GetInt32());
    }

    [Fact]
    public async Task Equipment_needs_an_explicit_initial_status_and_unique_code_without_partial_writes()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var typeId = await api.TypeIdAsync("RTG");
        var before = await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment");
        foreach (var (status, expected) in new (object? Status, string Code)[] { (null, "invalid_status"), ("maintenance", "invalid_status"), ("unreported", "invalid_status"), ("breakdown", "invalid_status"), ("isolated", "reason_required") })
        {
            var (code, body, _) = await api.Post($"{A}/admin/equipment", new { code = "ST-RTG-01", equipmentTypeId = typeId, initialStatus = status });
            Assert.Equal((HttpStatusCode)422, code);
            Assert.Equal(expected, Api.Code(body));
        }
        Assert.Equal(before, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment"));
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.OperationalStatusChange sc JOIN eq.Equipment e ON e.Id = sc.EquipmentId WHERE e.Code = 'ST-RTG-01'"));

        var created = await api.CreateEquipmentAsync("ST-RTG-01", "RTG", "isolated", "Synthetic: awaiting inspection");
        Assert.Equal("isolated", created.GetProperty("status").GetProperty("current").GetString());
        Assert.Equal("unassigned", created.GetProperty("modelAssociation").GetString());
        Assert.Equal(JsonValueKind.Null, created.GetProperty("commissionedOn").ValueKind);   // never inferred
        Assert.Equal(JsonValueKind.Null, created.GetProperty("serialNumber").ValueKind);
        var (dupStatus, dupBody, _) = await api.Post($"{A}/admin/equipment", new { code = " st-rtg-01 ", equipmentTypeId = typeId, initialStatus = "readyForOps" });
        Assert.Equal(HttpStatusCode.Conflict, dupStatus); Assert.Equal("duplicate_code", Api.Code(dupBody));

        await using var ctx = db.NewContext();
        var e = await ctx.Equipment.AsNoTracking().SingleAsync(x => x.Code == "ST-RTG-01");
        var events = await ctx.OperationalStatusChanges.AsNoTracking().Where(c => c.EquipmentId == e.Id).ToListAsync();
        var first = Assert.Single(events);
        Assert.Equal("initialization", first.Kind);
        Assert.Null(first.PreviousStatus);
        Assert.Equal(first.Id, e.CurrentStatusChangeId);
        Assert.Equal(api.User.Binding, first.RecordedByProfileId);
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.AuditEntry WHERE EquipmentId = '{e.Id}' AND Action IN ('equipment.create', 'status.initialize')"));

        // Edit to another equipment's code is refused; stale versions get 409 with the current representation.
        var other = await api.CreateEquipmentAsync("ST-RTG-02", "RTG");
        var (s2, b2, _) = await api.Put($"{A}/admin/equipment/{other.GetProperty("id").GetString()}", new { version = other.GetProperty("version").GetString(), code = "ST-RTG-01" });
        Assert.Equal(HttpStatusCode.Conflict, s2); Assert.Equal("duplicate_code", Api.Code(b2));
        await api.Ok(api.Put($"{A}/admin/equipment/{other.GetProperty("id").GetString()}", new { version = other.GetProperty("version").GetString(), code = "ST-RTG-02", name = "renamed" }));
        var (s3, b3, _) = await api.Put($"{A}/admin/equipment/{other.GetProperty("id").GetString()}", new { version = other.GetProperty("version").GetString(), code = "ST-RTG-02", name = "stale" });
        Assert.Equal(HttpStatusCode.Conflict, s3); Assert.Equal("version_conflict", Api.Code(b3));
        Assert.True(b3.TryGetProperty("current", out _));

        // Strict bodies and idempotent POST replay.
        var (s4, b4, _) = await api.Post($"{A}/admin/equipment", new { code = "ST-RTG-03", equipmentTypeId = typeId, initialStatus = "readyForOps", currentStatusSource = "auto" });
        Assert.Equal(HttpStatusCode.BadRequest, s4); Assert.Equal("unknown_property", Api.Code(b4));
        var key = Guid.NewGuid();
        var payload = new { code = "ST-RTG-04", equipmentTypeId = typeId, initialStatus = "readyForOps" };
        var r1 = await api.Post($"{A}/admin/equipment", payload, key);
        var r2 = await api.Post($"{A}/admin/equipment", payload, key);
        Assert.Equal(HttpStatusCode.Created, r2.Status);
        Assert.Equal("true", r2.Raw.Headers.GetValues("Idempotent-Replayed").Single());
        Assert.Equal(r1.Body.GetProperty("id").GetString(), r2.Body.GetProperty("id").GetString());
        Assert.Equal(1, await db.ScalarAsync("SELECT COUNT(*) FROM eq.Equipment WHERE Code = 'ST-RTG-04'"));
        var (s5, b5, _) = await api.Post($"{A}/admin/equipment", new { code = "ST-RTG-05", equipmentTypeId = typeId, initialStatus = "readyForOps" }, key);
        Assert.Equal((HttpStatusCode)422, s5); Assert.Equal("idempotency_key_reused", Api.Code(b5));
    }

    [Fact]
    public async Task Template_is_reviewable_before_use_and_two_QCs_get_distinct_positions_that_survive_template_changes()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.FamilyAsync();
        var modelId = family.GetProperty("id").GetString();

        // A QC cannot take an unreviewed (draft) family.
        var qcDraft = await api.CreateEquipmentAsync("TPL-QC-00");
        if (family.GetProperty("status").GetString() != "active")
        {
            var (s0, b0, _) = await api.Post($"{A}/admin/equipment/{qcDraft.GetProperty("id").GetString()}/model-association",
                new { version = qcDraft.GetProperty("version").GetString(), equipmentModelId = modelId, note = "too early" });
            Assert.Equal((HttpStatusCode)422, s0); Assert.Equal("model_not_active", Api.Code(b0));
        }

        family = await api.EnsureFamilyActiveAsync();
        var templates = await api.Ok(api.Get($"{A}/admin/equipment-models/{modelId}/position-templates"));
        var list = templates.GetProperty("templates").EnumerateArray().ToList();
        Assert.Equal(388, list.Count(t => t.GetProperty("sources").GetProperty("origin").GetString() == "sceneManifest"));
        var motor = list.First(t => t.GetProperty("semanticKey").GetString()!.StartsWith("hoist.", StringComparison.Ordinal));
        Assert.Equal(motor.GetProperty("semanticKey").GetString(), motor.GetProperty("sources").GetProperty("nodeKey").GetString());
        Assert.Contains(list, t => t.GetProperty("sources").GetProperty("provenance").GetProperty("sources").EnumerateArray().Any(s => s.GetProperty("drawing").GetString()!.StartsWith("J526A", StringComparison.Ordinal)));
        Assert.DoesNotContain(list, t => t.GetProperty("semanticKey").GetString()!.StartsWith("container.", StringComparison.Ordinal));

        var qc1 = await api.CreateEquipmentAsync("TPL-QC-01");
        var qc2 = await api.CreateEquipmentAsync("TPL-QC-02", status: "isolated", reason: "Synthetic test");
        var s1 = await api.AssociateAndInstantiateAsync(qc1, family);
        var s2 = await api.AssociateAndInstantiateAsync(qc2, family);
        var p1 = Api.Positions(s1).ToDictionary(p => p.GetProperty("semanticKey").GetString()!, p => p.GetProperty("id").GetString()!);
        var p2 = Api.Positions(s2).ToDictionary(p => p.GetProperty("semanticKey").GetString()!, p => p.GetProperty("id").GetString()!);
        Assert.Equal(388, p1.Count);
        Assert.Equal(p1.Keys.Order(), p2.Keys.Order());                       // same geometry and keys
        Assert.Empty(p1.Values.Intersect(p2.Values));                           // distinct equipment-specific identities (ADM02)
        Assert.All(Api.Positions(s1), p => Assert.Equal("active", p.GetProperty("state").GetString()));

        // Template edits change only the template: rename, deactivate and add.
        var renamed = list.First(t => t.GetProperty("semanticKey").GetString() == motor.GetProperty("semanticKey").GetString());
        await api.Ok(api.Put($"{A}/admin/equipment-models/{modelId}/position-templates/{renamed.GetProperty("id").GetString()}", new
        {
            version = renamed.GetProperty("version").GetString(), semanticKey = renamed.GetProperty("semanticKey").GetString(), subDefinitionId = renamed.GetProperty("subDefinitionId").GetString(),
            displayName = "Renamed in template only", positionKind = renamed.GetProperty("kind").GetString(), uom = renamed.GetProperty("uom").GetString(),
        }));
        var deactivated = list.Last();
        await api.Ok(api.Post($"{A}/admin/equipment-models/{modelId}/position-templates/{deactivated.GetProperty("id").GetString()}/deactivate", new { version = deactivated.GetProperty("version").GetString(), reason = "Test" }));
        var (frozenStatus, frozenBody, _) = await api.Put($"{A}/admin/equipment-models/{modelId}/position-templates/{renamed.GetProperty("id").GetString()}", new
        {
            version = (await api.Ok(api.Get($"{A}/admin/equipment-models/{modelId}/position-templates"))).GetProperty("templates").EnumerateArray().Single(t => t.GetProperty("id").GetString() == renamed.GetProperty("id").GetString()).GetProperty("version").GetString(),
            semanticKey = "hoist.renamed.key", subDefinitionId = renamed.GetProperty("subDefinitionId").GetString(), displayName = "x", positionKind = renamed.GetProperty("kind").GetString(), uom = renamed.GetProperty("uom").GetString(),
        });
        Assert.Equal(HttpStatusCode.Conflict, frozenStatus);
        Assert.Contains(Api.Code(frozenBody), new[] { "template_frozen", "position_key_frozen" });
        var newTemplate = await api.Ok(api.Post($"{A}/admin/equipment-models/{modelId}/position-templates", new
        {
            semanticKey = "hoist.test.added-position", subDefinitionId = renamed.GetProperty("subDefinitionId").GetString(), displayName = "Added later (synthetic test)",
        }));
        await api.Ok(api.Post($"{A}/admin/equipment-models/{modelId}/position-templates/confirm", new { templateIds = new[] { newTemplate.GetProperty("id").GetString() } }));

        // Preview after the change: additions only.
        var preview = await api.Ok(api.Post($"{A}/admin/equipment/{qc1.GetProperty("id").GetString()}/instantiation/preview", new { templateRevision = 0, includeUnknownSubDefinitionIds = Array.Empty<string>() }));
        var additions = preview.GetProperty("additions").GetProperty("positions").EnumerateArray().Select(p => p.GetProperty("semanticKey").GetString()).ToList();
        Assert.Equal(["hoist.test.added-position"], additions);
        await api.Ok(api.Post($"{A}/admin/equipment/{qc1.GetProperty("id").GetString()}/instantiation", new { templateRevision = preview.GetProperty("templateRevision").GetInt32(), includeUnknownSubDefinitionIds = Array.Empty<string>() }));
        var after = await api.Ok(api.Get($"{A}/admin/equipment/{qc1.GetProperty("id").GetString()}/structure"));
        var afterPositions = Api.Positions(after).ToList();
        Assert.Equal(389, afterPositions.Count);
        foreach (var (key, id) in p1)
        {
            var p = afterPositions.Single(x => x.GetProperty("semanticKey").GetString() == key);
            Assert.Equal(id, p.GetProperty("id").GetString());                // same identity
            Assert.Equal("active", p.GetProperty("state").GetString());       // the deactivated template's position stays active
        }
        Assert.NotEqual("Renamed in template only", afterPositions.Single(x => x.GetProperty("semanticKey").GetString() == motor.GetProperty("semanticKey").GetString()).GetProperty("displayName").GetString());
        Assert.Equal(388, Api.Positions(await api.Ok(api.Get($"{A}/admin/equipment/{qc2.GetProperty("id").GetString()}/structure"))).Count()); // other QC untouched

        // A stale preview revision is refused.
        var (staleStatus, staleBody, _) = await api.Post($"{A}/admin/equipment/{qc2.GetProperty("id").GetString()}/instantiation", new { templateRevision = 1, includeUnknownSubDefinitionIds = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.Conflict, staleStatus); Assert.Equal("version_conflict", Api.Code(staleBody));
    }

    [Fact]
    public async Task Forged_cross_equipment_parent_ids_are_refused_by_the_API_and_by_the_database()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.EnsureFamilyActiveAsync();
        var qa = await api.CreateEquipmentAsync("FORGE-QC-A");
        var qb = await api.CreateEquipmentAsync("FORGE-QC-B");
        var sa = await api.AssociateAndInstantiateAsync(qa, family);
        var sb = await api.AssociateAndInstantiateAsync(qb, family);
        var subB = Api.Subs(sb).First();
        var posB = Api.Positions(sb).First();
        var aId = qa.GetProperty("id").GetString();

        var (s1, b1, _) = await api.Post($"{A}/admin/equipment/{aId}/positions", new { name = "Forged", subInstanceId = subB.GetProperty("instanceId").GetString(), semanticKey = "hoist.forged.position" });
        Assert.Equal((HttpStatusCode)422, s1); Assert.Equal("target_not_in_equipment", Api.Code(b1));
        var (s2, b2, _) = await api.Post($"{A}/admin/equipment/{aId}/positions/confirm", new { positionIds = new[] { posB.GetProperty("id").GetString() } });
        Assert.Equal((HttpStatusCode)422, s2); Assert.Equal("target_not_in_equipment", Api.Code(b2));
        var (s3, b3, _) = await api.Put($"{A}/admin/equipment/{aId}/positions/{posB.GetProperty("id").GetString()}/spare-part", new { version = posB.GetProperty("version").GetString(), isMajorSparePart = false });
        Assert.Equal((HttpStatusCode)422, s3); Assert.Equal("target_not_in_equipment", Api.Code(b3));
        var (s4, b4, _) = await api.Post($"{A}/admin/equipment/{aId}/mechanism-instances/{subB.GetProperty("instanceId").GetString()}/deactivate", new { reason = "forged" });
        Assert.Equal((HttpStatusCode)422, s4); Assert.Equal("target_not_in_equipment", Api.Code(b4));

        // Direct database writes that bypass the API fail on the composite foreign keys.
        await using (var ctx = db.NewContext())
        {
            var subOfB = await ctx.SubMechanismInstances.AsNoTracking().FirstAsync(s => s.Id == Guid.Parse(subB.GetProperty("instanceId").GetString()!));
            ctx.PartPositions.Add(new PartPosition
            {
                Id = Guid.NewGuid(), EquipmentId = Guid.Parse(aId!), MainInstanceId = subOfB.MainInstanceId, SubInstanceId = subOfB.Id, SemanticKey = "hoist.forged.db",
                DisplayName = "forged", PositionKind = "serialized", Uom = "ea", State = "draft", SourceReferencesJson = "[]", CreatedUtc = DateTime.UtcNow,
            });
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
        await using (var ctx = db.NewContext())
        {
            var mainOfB = await ctx.MainMechanismInstances.AsNoTracking().FirstAsync(m => m.EquipmentId == Guid.Parse(qb.GetProperty("id").GetString()!));
            var anySub = await ctx.SubMechanismDefinitions.AsNoTracking().FirstAsync(s => s.MainDefinitionId == mainOfB.MainDefinitionId && s.IsActive);
            ctx.SubMechanismInstances.Add(new SubMechanismInstance
            {
                Id = Guid.NewGuid(), EquipmentId = Guid.Parse(aId!), MainInstanceId = mainOfB.Id, MainDefinitionId = mainOfB.MainDefinitionId, SubDefinitionId = anySub.Id, State = "active", CreatedUtc = DateTime.UtcNow,
            });
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
        await using (var ctx = db.NewContext())
        {
            // A sub instance whose sub definition belongs to another main definition is impossible too.
            var mainOfA = await ctx.MainMechanismInstances.AsNoTracking().FirstAsync(m => m.EquipmentId == Guid.Parse(aId!));
            var foreignSub = await ctx.SubMechanismDefinitions.AsNoTracking().FirstAsync(s => s.MainDefinitionId != mainOfA.MainDefinitionId && !s.IsReserved);
            ctx.SubMechanismInstances.Add(new SubMechanismInstance
            {
                Id = Guid.NewGuid(), EquipmentId = Guid.Parse(aId!), MainInstanceId = mainOfA.Id, MainDefinitionId = mainOfA.MainDefinitionId, SubDefinitionId = foreignSub.Id, State = "active", CreatedUtc = DateTime.UtcNow,
            });
            await Assert.ThrowsAsync<DbUpdateException>(() => ctx.SaveChangesAsync());
        }
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.PartPosition WHERE SemanticKey LIKE 'hoist.forged%'"));

        // A binding cannot map another equipment's position either.
        var versionId = family.GetProperty("sceneVersions")[0].GetProperty("id").GetString();
        var validation = await api.Ok(api.Post($"{A}/admin/equipment/{aId}/scene-binding/validate", new
        {
            sceneModelVersionId = versionId, mappings = new[] { new { nodeKey = posB.GetProperty("semanticKey").GetString(), partPositionId = posB.GetProperty("id").GetString(), note = "forged" } },
        }));
        Assert.False(validation.GetProperty("report").GetProperty("ok").GetBoolean());
        Assert.NotEmpty(Api.Positions(sa));
    }

    [Fact]
    public async Task Used_definitions_and_positions_deactivate_without_breaking_history_and_new_selection_is_restricted()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.EnsureFamilyActiveAsync();
        var qc = await api.CreateEquipmentAsync("DEACT-QC-01");
        var structure = await api.AssociateAndInstantiateAsync(qc, family);
        var qcId = qc.GetProperty("id").GetString();
        var sub = Api.Subs(structure).First(s => s.GetProperty("code").GetString() == "153");   // elevator, used by positions
        var cat = await api.Ok(api.Get($"{A}/catalog/mechanisms"));
        var def = cat.GetProperty("subs").EnumerateArray().Single(s => s.GetProperty("code").GetString() == "153");
        await api.Ok(api.Post($"{A}/admin/catalog/sub-mechanisms/{def.GetProperty("id").GetString()}/deactivate", new { version = def.GetProperty("version").GetString(), reason = "Test deactivation" }));
        try
        {
            var after = await api.Ok(api.Get($"{A}/admin/equipment/{qcId}/structure"));
            var subAfter = Api.Subs(after).Single(s => s.GetProperty("code").GetString() == "153");
            Assert.False(subAfter.GetProperty("definitionActive").GetBoolean());
            Assert.Equal(sub.GetProperty("positions").GetArrayLength(), subAfter.GetProperty("positions").GetArrayLength());   // still readable
            var (s1, b1, _) = await api.Post($"{A}/admin/equipment/{qcId}/positions", new { name = "New under inactive", subInstanceId = sub.GetProperty("instanceId").GetString(), semanticKey = "access.elevator.inactive-test" });
            Assert.Equal((HttpStatusCode)422, s1); Assert.Equal("definition_inactive", Api.Code(b1));
            var other = await api.CreateEquipmentAsync("DEACT-QC-02");
            var (s2, b2, _) = await api.Post($"{A}/admin/equipment/{other.GetProperty("id").GetString()}/mechanism-instances", new { subDefinitionId = def.GetProperty("id").GetString() });
            Assert.Equal((HttpStatusCode)422, s2); Assert.Equal("definition_inactive", Api.Code(b2));
        }
        finally
        {
            cat = await api.Ok(api.Get($"{A}/catalog/mechanisms"));
            def = cat.GetProperty("subs").EnumerateArray().Single(s => s.GetProperty("code").GetString() == "153");
            await api.Ok(api.Post($"{A}/admin/catalog/sub-mechanisms/{def.GetProperty("id").GetString()}/activate", new { version = def.GetProperty("version").GetString(), reason = "Test restore" }));
        }

        // Position deactivation keeps the row; a confirmed key is frozen; drafts can be deleted, confirmed positions cannot.
        var pos = Api.Positions(structure).First();
        var (s3, b3, _) = await api.Put($"{A}/admin/equipment/{qcId}/positions/{pos.GetProperty("id").GetString()}", new { version = pos.GetProperty("version").GetString(), name = "x", semanticKey = "hoist.rekeyed.test" });
        Assert.Equal(HttpStatusCode.Conflict, s3); Assert.Equal("position_key_frozen", Api.Code(b3));
        var deact = await api.Ok(api.Post($"{A}/admin/equipment/{qcId}/positions/{pos.GetProperty("id").GetString()}/deactivate", new { version = pos.GetProperty("version").GetString(), reason = "Test" }));
        Assert.Equal("deactivated", deact.GetProperty("state").GetString());
        var (s4, b4, _) = await api.Post($"{A}/admin/equipment/{qcId}/positions/{pos.GetProperty("id").GetString()}/delete", new { version = deact.GetProperty("version").GetString(), reason = "Test" });
        Assert.Equal(HttpStatusCode.Conflict, s4); Assert.Equal("history_exists", Api.Code(b4));
        var draft = await api.Ok(api.Post($"{A}/admin/equipment/{qcId}/positions", new { name = "Draft extra", subInstanceId = Api.Subs(structure).First().GetProperty("instanceId").GetString(), semanticKey = "hoist.extra.draft-test" }));
        var (dupStatus, dupBody, _) = await api.Post($"{A}/admin/equipment/{qcId}/positions", new { name = "Dup", subInstanceId = Api.Subs(structure).First().GetProperty("instanceId").GetString(), semanticKey = "hoist.extra.draft-test" });
        Assert.Equal(HttpStatusCode.Conflict, dupStatus); Assert.Equal("duplicate_semantic_key", Api.Code(dupBody));
        var (cStatus, cBody, _) = await api.Post($"{A}/admin/equipment/{qcId}/positions", new { name = "Container", subInstanceId = Api.Subs(structure).First().GetProperty("instanceId").GetString(), semanticKey = "container.machinery-house" });
        Assert.Equal((HttpStatusCode)422, cStatus); Assert.Equal("validation_failed", Api.Code(cBody));
        await api.Ok(api.Post($"{A}/admin/equipment/{qcId}/positions/{draft.GetProperty("id").GetString()}/delete", new { version = draft.GetProperty("version").GetString(), reason = "Test" }));

        // Retire: excluded from active lists, history readable; reactivation needs an explicit status.
        var current = await api.Ok(api.Get($"{A}/admin/equipment/{qcId}"));
        await api.Ok(api.Post($"{A}/admin/equipment/{qcId}/retire", new { version = current.GetProperty("version").GetString(), reason = "Test retire" }));
        var active = await api.Ok(api.Get($"{A}/admin/equipment?lifecycle=active"));
        Assert.DoesNotContain(active.GetProperty("items").EnumerateArray(), e => e.GetProperty("id").GetString() == qcId);
        Assert.Equal(Api.Positions(structure).Count(), Api.Positions(await api.Ok(api.Get($"{A}/admin/equipment/{qcId}/structure"))).Count());
        current = await api.Ok(api.Get($"{A}/admin/equipment/{qcId}"));
        var (rs, rb, _) = await api.Post($"{A}/admin/equipment/{qcId}/reactivate", new { version = current.GetProperty("version").GetString(), reason = "Back" });
        Assert.Equal((HttpStatusCode)422, rs); Assert.Equal("invalid_status", Api.Code(rb));
        var reactivated = await api.Ok(api.Post($"{A}/admin/equipment/{qcId}/reactivate", new { version = current.GetProperty("version").GetString(), reason = "Back", status = "readyForOps" }));
        Assert.Equal("active", reactivated.GetProperty("lifecycle").GetString());
        Assert.Equal(2, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.OperationalStatusChange WHERE EquipmentId = '{qcId}'"));
    }

    [Fact]
    public async Task Applicability_is_per_model_and_unknown_is_never_assumed()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var cat = await api.Ok(api.Get($"{A}/catalog/mechanisms"));
        string Sub(string code) => cat.GetProperty("subs").EnumerateArray().Single(s => s.GetProperty("code").GetString() == code).GetProperty("id").GetString()!;
        var rtgModel = await api.Ok(api.Post($"{A}/admin/equipment-models", new { code = "SYN-RTG-MODEL", name = "Synthetic RTG model (test)", equipmentTypeId = await api.TypeIdAsync("RTG") }));
        var modelId = rtgModel.GetProperty("id").GetString();
        var app = await api.Ok(api.Get($"{A}/equipment-models/{modelId}/applicability"));
        Assert.All(app.GetProperty("entries").EnumerateArray(), e => Assert.Equal("unknown", e.GetProperty("state").GetString()));
        var (rs, rb, _) = await api.Put($"{A}/admin/equipment-models/{modelId}/applicability", new { version = app.GetProperty("model").GetProperty("version").GetString(), entries = new[] { new { subDefinitionId = Sub("048"), state = "applicable" } } });
        Assert.Equal((HttpStatusCode)422, rs); Assert.Equal("validation_failed", Api.Code(rb));
        app = await api.Ok(api.Put($"{A}/admin/equipment-models/{modelId}/applicability", new
        {
            version = app.GetProperty("model").GetProperty("version").GetString(),
            entries = new object[]
            {
                new { subDefinitionId = Sub("044"), state = "applicable", note = "tyres (synthetic test)", sourceReference = "Admin decision" },
                new { subDefinitionId = Sub("091"), state = "applicable", note = "engine (synthetic test)", sourceReference = "Admin decision" },
                new { subDefinitionId = Sub("021"), state = "notApplicable", note = "no rope trolley (synthetic test)", sourceReference = "Admin decision" },
            },
        }));
        Assert.Equal(1, app.GetProperty("model").GetProperty("templateRevision").GetInt32());
        Assert.Equal("applicable", app.GetProperty("entries").EnumerateArray().Single(e => e.GetProperty("code").GetString() == "044").GetProperty("state").GetString());

        // QC family: tyre and engine entries do not become installed QC systems.
        var family = await api.EnsureFamilyActiveAsync();
        var qcApp = await api.Ok(api.Get($"{A}/equipment-models/{family.GetProperty("id").GetString()}/applicability"));
        foreach (var code in new[] { "043", "044", "045", "047", "064", "091", "092", "093", "094", "154", "155" })
            Assert.NotEqual("applicable", qcApp.GetProperty("entries").EnumerateArray().Single(e => e.GetProperty("code").GetString() == code).GetProperty("state").GetString());
        var qc = await api.CreateEquipmentAsync("APP-QC-01");
        var structure = await api.AssociateAndInstantiateAsync(qc, family, confirm: false);
        var codes = Api.Subs(structure).Select(s => s.GetProperty("code").GetString()).ToList();
        Assert.DoesNotContain("044", codes);
        Assert.DoesNotContain("091", codes);
        Assert.All(Api.Positions(structure), p => Assert.Equal("draft", p.GetProperty("state").GetString()));   // Admin confirms afterwards
        var preview = await api.Ok(api.Post($"{A}/admin/equipment/{qc.GetProperty("id").GetString()}/instantiation/preview", new { templateRevision = 0, includeUnknownSubDefinitionIds = Array.Empty<string>() }));
        Assert.Contains(preview.GetProperty("unknownApplicabilityNeedingDecision").EnumerateArray(), u => u.GetProperty("code").GetString() == "047");

        // An RTG cannot take the QC family.
        var rtg = await api.CreateEquipmentAsync("APP-RTG-01", "RTG");
        var (s1, b1, _) = await api.Post($"{A}/admin/equipment/{rtg.GetProperty("id").GetString()}/model-association", new { version = rtg.GetProperty("version").GetString(), equipmentModelId = family.GetProperty("id").GetString(), note = "wrong type" });
        Assert.Equal((HttpStatusCode)422, s1); Assert.Equal("target_not_in_equipment", Api.Code(b1));
    }

    [Fact]
    public async Task Source_parameters_keep_conflicts_and_total_lift_label_and_resolution_keeps_observations()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.FamilyAsync();
        var modelId = family.GetProperty("id").GetString();
        var parameters = await api.Ok(api.Get($"{A}/equipment-models/{modelId}/parameters"));
        var items = parameters.GetProperty("items").EnumerateArray().ToList();
        var gantry = items.Single(i => i.GetProperty("code").GetString() == "gantry-speed");
        Assert.True(gantry.GetProperty("conflict").GetBoolean());
        Assert.Equal("unresolvedConflict", gantry.GetProperty("effective").GetProperty("basis").GetString());
        Assert.Equal([45.5m, 46m], gantry.GetProperty("observations").EnumerateArray().Select(o => o.GetProperty("value").GetDecimal()).Order());
        var lift = items.Single(i => i.GetProperty("code").GetString() == "total-lift-height");
        Assert.Equal("Total lift height", lift.GetProperty("label").GetString());
        Assert.Equal("Not overall crane height", lift.GetProperty("effective").GetProperty("condition").GetString());
        Assert.Equal(63m, lift.GetProperty("effective").GetProperty("value").GetDecimal());
        Assert.DoesNotContain(items, i => i.GetProperty("code").GetString()!.Contains("overall", StringComparison.Ordinal));
        Assert.True(items.Single(i => i.GetProperty("code").GetString() == "trolley-motor-power").GetProperty("conflict").GetBoolean()); // 275 vs 270 (U-02)
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'gantry-speed'"));     // no value chosen by import

        var (s0, b0, _) = await api.Post($"{A}/admin/parameters/values", new { parameterCode = "gantry-speed", scopeType = "equipmentModel", scopeId = modelId, numericValue = 46 });
        Assert.Equal((HttpStatusCode)422, s0); Assert.Equal("reason_required", Api.Code(b0));
        var chosen = gantry.GetProperty("observations").EnumerateArray().Single(o => o.GetProperty("value").GetDecimal() == 46m).GetProperty("id").GetString();
        var r1 = await api.Ok(api.Post($"{A}/admin/parameters/values", new { parameterCode = "gantry-speed", scopeType = "equipmentModel", scopeId = modelId, numericValue = 46, selectedObservationId = chosen, reason = "GA sheet governs (synthetic test decision)" }));
        Assert.Equal("resolvedConflict", r1.GetProperty("basis").GetString());
        var r2 = await api.Ok(api.Post($"{A}/admin/parameters/values", new { parameterCode = "gantry-speed", scopeType = "equipmentModel", scopeId = modelId, numericValue = 45.5, reason = "Revised (synthetic test decision)" }));
        Assert.Equal(r1.GetProperty("id").GetString(), r2.GetProperty("superseded").GetString());
        gantry = (await api.Ok(api.Get($"{A}/equipment-models/{modelId}/parameters"))).GetProperty("items").EnumerateArray().Single(i => i.GetProperty("code").GetString() == "gantry-speed");
        Assert.Equal("modelValue", gantry.GetProperty("effective").GetProperty("basis").GetString());
        Assert.Equal(2, gantry.GetProperty("observations").GetArrayLength());           // observations stay visible
        Assert.Equal(1, gantry.GetProperty("history").GetArrayLength());                // superseded value kept
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = 'gantry-speed'"));
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.AuditEntry WHERE Action = 'parameter.resolve'"));
    }

    [Fact]
    public async Task Major_spare_part_designation_is_per_equipment_with_life_override_and_history()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.EnsureFamilyActiveAsync();
        var type = await api.Ok(api.Post($"{A}/admin/spare-part-types", new { code = "test-hoist-motor", name = "Hoist motor (synthetic test type)", defaultExpectedLifeMonths = 120 }));
        var (badStatus, _, _) = await api.Post($"{A}/admin/spare-part-types", new { code = "test-bad-life", name = "Bad", defaultExpectedLifeMonths = 0 });
        Assert.Equal((HttpStatusCode)422, badStatus);
        var q1 = await api.CreateEquipmentAsync("SP-QC-01");
        var q2 = await api.CreateEquipmentAsync("SP-QC-02");
        var s1 = await api.AssociateAndInstantiateAsync(q1, family);
        var s2 = await api.AssociateAndInstantiateAsync(q2, family);
        var key = Api.Positions(s1).First().GetProperty("semanticKey").GetString();
        var pos1 = Api.Positions(s1).Single(p => p.GetProperty("semanticKey").GetString() == key);
        var updated = await api.Ok(api.Put($"{A}/admin/equipment/{q1.GetProperty("id").GetString()}/positions/{pos1.GetProperty("id").GetString()}/spare-part",
            new { version = pos1.GetProperty("version").GetString(), isMajorSparePart = true, sparePartTypeId = type.GetProperty("id").GetString(), expectedLifeMonthsOverride = 96 }));
        Assert.True(updated.GetProperty("isMajorSparePart").GetBoolean());
        Assert.Equal(96, updated.GetProperty("expectedLifeMonthsOverride").GetInt32());
        var pos2 = Api.Positions(await api.Ok(api.Get($"{A}/admin/equipment/{q2.GetProperty("id").GetString()}/structure"))).Single(p => p.GetProperty("semanticKey").GetString() == key);
        Assert.False(pos2.GetProperty("isMajorSparePart").GetBoolean());              // the other QC keeps its own register (SP01)
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartConditionHistory WHERE PartPositionId = '{pos1.GetProperty("id").GetString()}' AND Source = 'designation'"));
        Assert.Equal(1, await db.ScalarAsync($"SELECT COUNT(*) FROM eq.SparePartCondition WHERE PartPositionId = '{pos1.GetProperty("id").GetString()}' AND Condition IS NULL")); // condition not invented
        var (lifeStatus, _, _) = await api.Put($"{A}/admin/equipment/{q1.GetProperty("id").GetString()}/positions/{pos1.GetProperty("id").GetString()}/spare-part",
            new { version = updated.GetProperty("version").GetString(), isMajorSparePart = true, sparePartTypeId = type.GetProperty("id").GetString(), expectedLifeMonthsOverride = 601 });
        Assert.Equal((HttpStatusCode)422, lifeStatus);

        var designation = $"{A}/admin/equipment/{q1.GetProperty("id").GetString()}/positions/{pos1.GetProperty("id").GetString()}/spare-part";
        var longerLife = new { version = updated.GetProperty("version").GetString(), isMajorSparePart = true, sparePartTypeId = type.GetProperty("id").GetString(), expectedLifeMonthsOverride = 108 };
        Assert.Equal("approval_reason_required", Api.Code((await api.Put(designation, longerLife)).Body));
        var eqTeam = await db.AddUserAsync(EqRoles.EqTeam);
        Assert.Equal(HttpStatusCode.Forbidden, (await api.SendAsync(HttpMethod.Put, designation, longerLife, asUser: eqTeam, approvalReason: "Synthetic extension")).Status);
        var extended = await api.Ok(api.SendAsync(HttpMethod.Put, designation, longerLife, approvalReason: "Synthetic life assessment"));
        Assert.Equal(108, extended.GetProperty("expectedLifeMonthsOverride").GetInt32());
        await using (var context = db.NewContext())
            Assert.True(await context.ApprovalRequests.AnyAsync(row => row.TargetKey == $"position:{pos1.GetProperty("id").GetString()}" && row.State == "selfAuthorised"));

        // Retired types are refused for new designations; commissioning date is an Admin field and never in the future.
        await api.Ok(api.Post($"{A}/admin/spare-part-types/{type.GetProperty("id").GetString()}/deactivate", new { version = type.GetProperty("version").GetString(), reason = "Test retire" }));
        var (retiredStatus, retiredBody, _) = await api.Put($"{A}/admin/equipment/{q2.GetProperty("id").GetString()}/positions/{pos2.GetProperty("id").GetString()}/spare-part",
            new { version = pos2.GetProperty("version").GetString(), isMajorSparePart = true, sparePartTypeId = type.GetProperty("id").GetString() });
        Assert.Equal((HttpStatusCode)422, retiredStatus); Assert.Equal("validation_failed", Api.Code(retiredBody));
        var e1 = await api.Ok(api.Get($"{A}/admin/equipment/{q1.GetProperty("id").GetString()}"));
        var (futureStatus, _, _) = await api.Put($"{A}/admin/equipment/{q1.GetProperty("id").GetString()}", new { version = e1.GetProperty("version").GetString(), code = "SP-QC-01", commissionedOn = "2999-01-01" });
        Assert.Equal((HttpStatusCode)422, futureStatus);
        var dated = await api.Ok(api.Put($"{A}/admin/equipment/{q1.GetProperty("id").GetString()}", new { version = e1.GetProperty("version").GetString(), code = "SP-QC-01", commissionedOn = "2012-06-01" }));
        Assert.Equal("2012-06-01", dated.GetProperty("commissionedOn").GetString());

        var settings = await api.Ok(api.Get($"{A}/admin/settings/eq"));
        Assert.Equal(90, settings.GetProperty("sparePartDueSoonDays").GetInt32());
        settings = await api.Ok(api.Put($"{A}/admin/settings/eq", new { version = (string?)null, sparePartDueSoonDays = 60, fleetRefreshSeconds = 60 }));
        Assert.Equal(60, settings.GetProperty("sparePartDueSoonDays").GetInt32());
    }

    [Fact]
    public async Task Scene_binding_uses_exact_keys_per_equipment_and_needs_a_verified_model()
    {
        db.RequireDb();
        var (factory, api) = await AdminAsync();
        using var host = factory;
        var family = await api.EnsureFamilyActiveAsync();
        var versionId = family.GetProperty("sceneVersions")[0].GetProperty("id").GetString();
        var unassigned = await api.CreateEquipmentAsync("BIND-QC-00");
        var (s0, b0, _) = await api.Post($"{A}/admin/equipment/{unassigned.GetProperty("id").GetString()}/scene-binding/validate", new { sceneModelVersionId = versionId });
        Assert.Equal((HttpStatusCode)422, s0); Assert.Equal("model_not_verified", Api.Code(b0));

        var q1 = await api.CreateEquipmentAsync("BIND-QC-01");
        var q2 = await api.CreateEquipmentAsync("BIND-QC-02");
        await api.AssociateAndInstantiateAsync(q1, family);
        await api.AssociateAndInstantiateAsync(q2, family);
        foreach (var q in new[] { q1, q2 })
        {
            var id = q.GetProperty("id").GetString();
            var v = await api.Ok(api.Post($"{A}/admin/equipment/{id}/scene-binding/validate", new { sceneModelVersionId = versionId }));
            var report = v.GetProperty("report");
            var unaccounted = report.GetProperty("unaccountedPositions").EnumerateArray().Select(x => x.GetString()!).ToList();
            if (unaccounted.Count > 0)
            {
                // Positions added by Admin without a scene node (another test may add one) are bound explicitly as noVisual (B3).
                var structure = await api.Ok(api.Get($"{A}/admin/equipment/{id}/structure"));
                var noVisual = Api.Positions(structure).Where(p => unaccounted.Contains(p.GetProperty("semanticKey").GetString()!))
                    .Select(p => new { partPositionId = p.GetProperty("id").GetString(), note = "No scene node (test)" }).ToList();
                v = await api.Ok(api.Post($"{A}/admin/equipment/{id}/scene-binding/validate", new { sceneModelVersionId = versionId, noVisual }));
                report = v.GetProperty("report");
            }
            Assert.True(report.GetProperty("ok").GetBoolean(), report.ToString());
            Assert.True(report.GetProperty("exactKeyProposals").GetInt32() >= 387);
            Assert.Equal(0, report.GetProperty("errorCount").GetInt32());
            var activated = await api.Ok(api.Post($"{A}/admin/equipment/{id}/scene-binding/activate", new { bindingId = v.GetProperty("bindingId").GetString(), version = v.GetProperty("version").GetString() }));
            Assert.Equal("active", activated.GetProperty("status").GetString());
        }
        // Each binding points at its own equipment's positions only (B8).
        Assert.Equal(0, await db.ScalarAsync("SELECT COUNT(*) FROM eq.SceneBindingEntry x JOIN eq.PartPosition p ON p.Id = x.PartPositionId WHERE p.EquipmentId <> x.EquipmentId"));
        Assert.Equal(2, await db.ScalarAsync("SELECT COUNT(*) FROM eq.EquipmentSceneBinding b JOIN eq.Equipment e ON e.Id = b.EquipmentId WHERE b.Status = 'active' AND e.Code LIKE 'BIND-QC-%'"));
    }
}
