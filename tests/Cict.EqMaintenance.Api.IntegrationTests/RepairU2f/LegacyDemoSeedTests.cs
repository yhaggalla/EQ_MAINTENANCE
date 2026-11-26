using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Cict.EqMaintenance.Api.IntegrationTests.RepairU2f;

public sealed class LegacyDemoSeedTests
{
    private const string SceneDirectory = "artifacts/models/cict-j526a-sts-scene/1";
    private static readonly ActorContext Actor = Actors.System("legacy-test");
    private static readonly SystemClock Clock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Upgraded_fixtures_keep_identity_and_bind_both_families_with_a_write_free_repeat(bool preassociated)
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P06Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        var legacy = await CreateFiveFixturesAsync(db, preassociated);
        var legacyIds = legacy.Values.ToArray();
        var openings = await db.OperationalStatusChanges.AsNoTracking().Where(row => legacyIds.Contains(row.EquipmentId))
            .OrderBy(row => row.Id).Select(row => row.Id).ToArrayAsync();
        var originalPositions = await db.PartPositions.AsNoTracking().OrderBy(row => row.Id)
            .Select(row => new { row.Id, row.EquipmentId, row.SemanticKey, row.ConfirmedUtc }).ToArrayAsync();
        var originalIds = originalPositions.Select(row => row.Id).ToArray();
        var fixture = await new FixtureSeeder(db, Clock).SeedAsync("legacy-test", default);
        Assert.Equal("applied", fixture.Outcome);
        Assert.Equal(67, fixture.Equipment.Count);
        Assert.Equal(0, fixture.PositionsPerEquipment["QC03"]);
        Assert.Equal(0, fixture.PositionsPerEquipment["RTG01"]);

        var storage = Directory.CreateTempSubdirectory("eq-u2h-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            var seeder = new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName));
            var seeded = await seeder.SeedAsync(source, P06Database.RepoRoot, "legacy-test", default);
            Assert.Equal("applied", seeded.Outcome);
            Assert.Equal(114, seeded.FacJobs);
            Assert.Equal(3, seeded.TechnicalValues);
            Assert.All(new[] { "pending", "current", "completed", "cancelled" }, state => Assert.True(seeded.JobsByState[state] > 0));
            Assert.True(seeded.SpareParts > 0 && seeded.EqEvidence > 0 && seeded.FacProofPhotos > 0 && seeded.FacJobPictures > 0);
            Assert.True(seeded.DemoApprovalHistoryRecorded);

            var register = await db.Equipment.AsNoTracking().ToDictionaryAsync(row => row.Code);
            Assert.Equal(FixtureSeeder.Set.Select(row => row.Code).Order(), register.Keys.Order());
            foreach (var (code, id) in legacy) Assert.Equal(id, register[code].Id);
            Assert.Equal(openings, await db.OperationalStatusChanges.AsNoTracking().Where(row => openings.Contains(row.Id))
                .OrderBy(row => row.Id).Select(row => row.Id).ToArrayAsync());
            Assert.Equal(originalPositions, await db.PartPositions.AsNoTracking().Where(row => originalIds.Contains(row.Id))
                .OrderBy(row => row.Id).Select(row => new { row.Id, row.EquipmentId, row.SemanticKey, row.ConfirmedUtc }).ToArrayAsync());
            Assert.Null(register["ES01"].EquipmentModelId);
            Assert.False(await db.PartPositions.AnyAsync(row => row.EquipmentId == legacy["ES01"]));

            var activeBindings = await (from binding in db.EquipmentSceneBindings.AsNoTracking()
                                        join version in db.SceneModelVersions on binding.SceneModelVersionId equals version.Id
                                        join model in db.SceneModels on version.SceneModelId equals model.Id
                                        join equipment in db.Equipment on binding.EquipmentId equals equipment.Id
                                        where binding.Status == BindingStatuses.Active
                                        select new { binding.Id, binding.ValidationReportJson, EquipmentCode = equipment.Code, SceneCode = model.Code, version.Version }).ToListAsync();
            Assert.Equal(60, activeBindings.Count);
            Assert.Equal(14, activeBindings.Count(row => row.SceneCode == "cict-j526a-sts-scene"));
            Assert.Equal(46, activeBindings.Count(row => row.SceneCode == RtgModelReference.SceneCode));
            Assert.All(activeBindings, row =>
            {
                Assert.Equal(1, row.Version);
                using var report = JsonDocument.Parse(row.ValidationReportJson);
                var qc = row.EquipmentCode.StartsWith("QC", StringComparison.Ordinal);
                Assert.Equal(qc ? 388 : 291, report.RootElement.GetProperty("exactKeyProposals").GetInt32());
                Assert.Equal(qc ? 19 : 9, report.RootElement.GetProperty("hotspots").GetInt32());
                Assert.Equal(0, report.RootElement.GetProperty("unboundPositionNodes").GetInt32());
            });

            var beforeRepeat = await CountsAsync(db);
            var files = FileList(storage);
            var repeated = await seeder.SeedAsync(source, P06Database.RepoRoot, "legacy-test", default);
            Assert.Equal("noChange", repeated.Outcome);
            Assert.Equal(JsonSerializer.Serialize(seeded), JsonSerializer.Serialize(repeated with { Outcome = "applied" }));
            Assert.Equal(beforeRepeat, await CountsAsync(db));
            Assert.Equal(files, FileList(storage));
        }
        finally { storage.Delete(recursive: true); }
    }

    [Fact]
    [SupportedOSPlatform("windows")]
    public async Task A_late_binding_refusal_rolls_back_demo_rows_assets_and_new_files_without_touching_prior_assets()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P06Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        await CreateFiveFixturesAsync(db, preassociated: true);
        await new FixtureSeeder(db, Clock).SeedAsync("legacy-test", default);
        var equipment = await db.Equipment.SingleAsync(row => row.Code == "QC04");
        var model = await db.EquipmentModels.SingleAsync(row => row.Code == ReferenceImporter.FamilyCode);
        var fleet = new FleetAdmin(db, Clock);
        await AssociateAsync(fleet, equipment, model);
        await fleet.InstantiateAsync(Actor, equipment.Id, new Instantiation(model.TemplateRevision, []), default);
        var oneDraft = await db.PartPositions.Where(row => row.EquipmentId == equipment.Id).Select(row => row.Id).FirstAsync();
        await fleet.ConfirmPositionsAsync(Actor, equipment.Id, new ConfirmPositions([oneDraft]), default);

        var storage = Directory.CreateTempSubdirectory("eq-u2h-rollback-");
        try
        {
            var store = new FileSystemFileStore(storage.FullName);
            await new SceneAssetPromoter(db, store, Clock).PromoteAsync(P06Database.Ref(SceneDirectory), SceneDirectory, "legacy-test", default);
            var files = FileList(storage);
            Assert.Equal(2, files.Length);
            var before = await CountsAsync(db);
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            var refused = await Assert.ThrowsAsync<ImportRefusedException>(() =>
                new DemoSeeder(db, Clock, store).SeedAsync(source, P06Database.RepoRoot, "legacy-test", default));
            Assert.Contains("QC04 could not bind every scene position", refused.Message);
            Assert.Contains("\"unboundPositionNodes\":387", refused.Message);
            Assert.Equal(before, await CountsAsync(db));
            Assert.Equal(files, FileList(storage));
            Assert.Equal(new[] { oneDraft }, await db.PartPositions.AsNoTracking().Where(row => row.EquipmentId == equipment.Id && row.State == PositionStates.Active)
                .Select(row => row.Id).ToArrayAsync());
        }
        finally { storage.Delete(recursive: true); }
    }

    private static string[] FileList(DirectoryInfo storage) => Directory.GetFiles(storage.FullName, "*", SearchOption.AllDirectories).Order().ToArray();

    private static async Task<int[]> CountsAsync(EqDbContext db) =>
        [await db.ReferenceImportBatches.CountAsync(), await db.AuditEntries.CountAsync(), await db.UserProfiles.CountAsync(),
         await db.OperationalStatusChanges.CountAsync(), await db.PartPositions.CountAsync(), await db.Jobs.CountAsync(),
         await db.SparePartConditions.CountAsync(), await db.ParameterValues.CountAsync(), await db.ApprovalRequests.CountAsync(),
         await db.FacJobs.CountAsync(), await db.FacProgressUpdates.CountAsync(), await db.FacPhotos.CountAsync(), await db.FacUploads.CountAsync(),
         await db.EquipmentModels.CountAsync(), await db.SceneModels.CountAsync(), await db.SceneModelVersions.CountAsync(),
         await db.SceneNodes.CountAsync(), await db.EquipmentSceneBindings.CountAsync(), await db.SceneBindingEntries.CountAsync(),
         await db.Documents.CountAsync()];

    private static async Task AssociateAsync(FleetAdmin fleet, Equipment row, EquipmentModel model) =>
        _ = await fleet.SetModelAssociationAsync(Actor, row.Id, new ModelAssociation(Versions.Token(row.RowVersion), model.Id, "Legacy verified model"), default);

    private static async Task<Dictionary<string, Guid>> CreateFiveFixturesAsync(EqDbContext db, bool preassociated)
    {
        var fleet = new FleetAdmin(db, Clock);
        var model = await db.EquipmentModels.SingleAsync(row => row.Code == ReferenceImporter.FamilyCode);
        var version = await db.SceneModelVersions.SingleAsync();
        await fleet.GenerateFromSceneAsync(Actor, model.Id, new GenerateTemplates(version.Id), default);
        var drafts = await db.PositionTemplates.Where(row => row.EquipmentModelId == model.Id && row.Status == TemplateStatuses.Draft).ToListAsync();
        var applicable = drafts.Select(row => row.SubDefinitionId).Distinct().ToArray();
        var entries = await db.ModelApplicabilities.Where(row => row.EquipmentModelId == model.Id && !applicable.Contains(row.SubDefinitionId))
            .Select(row => new ApplicabilityEntryIn(row.SubDefinitionId, row.State, row.Note, row.SourceReference)).ToListAsync();
        entries.AddRange(applicable.Select(id => new ApplicabilityEntryIn(id, ApplicabilityStates.Applicable, "Legacy scene classification", "J526A")));
        await fleet.ReplaceApplicabilityAsync(Actor, model.Id, new ReplaceApplicability(Versions.Token(model.RowVersion), entries), default);
        await fleet.ConfirmTemplatesAsync(Actor, model.Id, new ConfirmTemplates(drafts.Select(row => row.Id).ToList()), default);
        await fleet.SetModelStatusAsync(Actor, model.Id, ModelStatuses.Active, new VersionReason(Versions.Token(model.RowVersion), "Legacy verified model"), default);

        var types = await db.EquipmentTypes.ToDictionaryAsync(row => row.Code);
        var legacy = new Dictionary<string, Guid>();
        foreach (var (code, type, hasPositions) in new[] { ("QC01", "QC", true), ("QC02", "QC", true), ("QC03", "QC", false), ("RTG01", "RTG", false), ("ES01", "ES", false) })
        {
            var legacyCode = "SYN-" + code;
            var isolated = code is "QC02" or "ES01";
            await fleet.CreateEquipmentAsync(Actor, new CreateEquipment(legacyCode, "Synthetic " + code, types[type].Id, null, null, null,
                isolated ? OperationalStatuses.Isolated : OperationalStatuses.ReadyForOps, isolated ? "Legacy inspection" : null), default, DataOrigins.DevelopmentFixture);
            var row = await db.Equipment.SingleAsync(item => item.Code == legacyCode);
            legacy[code] = row.Id;
            if (hasPositions || (preassociated && code == "QC03")) await AssociateAsync(fleet, row, model);
            if (!hasPositions) continue;
            await fleet.InstantiateAsync(Actor, row.Id, new Instantiation(model.TemplateRevision, []), default);
            var positions = await db.PartPositions.Where(position => position.EquipmentId == row.Id).Select(position => position.Id).ToListAsync();
            Assert.Equal(388, positions.Count);
            await fleet.ConfirmPositionsAsync(Actor, row.Id, new ConfirmPositions(positions), default);
            var hotspotCodes = await db.SceneNodes.Where(node => node.Kind == SceneNodeKinds.Hotspot).Select(node => node.SubCode).Distinct().ToListAsync();
            var currentSubs = await db.SubMechanismInstances.Where(sub => sub.EquipmentId == row.Id).Select(sub => sub.SubDefinitionId).ToListAsync();
            var missingSubs = await db.SubMechanismDefinitions.Where(sub => hotspotCodes.Contains(sub.Code) && !currentSubs.Contains(sub.Id)).Select(sub => sub.Id).ToListAsync();
            foreach (var subId in missingSubs) await fleet.AddMechanismInstanceAsync(Actor, row.Id, new AddMechanismInstance(subId, "Legacy scene marker"), default);
            var bindings = new SceneBindingAdmin(db, Clock);
            var outcome = await bindings.ValidateAsync(Actor, row.Id, new ValidateBinding(version.Id, [], []), default);
            var binding = JsonSerializer.SerializeToElement(outcome.Body, JsonOptions);
            await bindings.ActivateAsync(Actor, row.Id, new ActivateBinding(binding.GetProperty("bindingId").GetGuid(), binding.GetProperty("version").GetString()), default);
        }
        return legacy;
    }
}
