using System.Net;
using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Api.IntegrationTests.P06;
using Cict.EqMaintenance.Api.IntegrationTests.P07;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Imports;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Xunit;
using HttpApi = Cict.EqMaintenance.Api.IntegrationTests.P06.Api;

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

            var qcIds = register.Where(row => row.Key.StartsWith("QC", StringComparison.Ordinal)).Select(row => row.Value.Id).ToArray();
            var qcPositions = await db.PartPositions.AsNoTracking().Where(row => qcIds.Contains(row.EquipmentId)).ToListAsync();
            Assert.All(qcIds, id => Assert.Equal(341, qcPositions.Count(row => row.EquipmentId == id && row.ComponentWorkbookRow.HasValue && row.State == PositionStates.Active)));
            Assert.DoesNotContain(qcPositions, row => row.State == PositionStates.Active && !row.ComponentWorkbookRow.HasValue);
            // Repair-U2y step 2 (D-504): the 03_12 QC list has 4,769 Original (mostly commissioning, D-487) and 533 Replacement events.
            Assert.Equal(4769 + 533,
                await db.SparePartConditionHistory.CountAsync(row => qcIds.Contains(row.EquipmentId) && row.Source == "qcWorkbook"));
            // D-507: the QC import sets the D-487 commissioning dates once (QC01-QC12 1 Feb 2013, QC13-QC14 1 Feb 2019).
            var commissioning = await db.Equipment.AsNoTracking().Where(e => qcIds.Contains(e.Id)).ToDictionaryAsync(e => e.Code, e => e.CommissionedOn);
            Assert.Equal(14, commissioning.Count);
            Assert.All(commissioning, row => Assert.Equal(PartWorkbookImporter.QcCommissionedOn(row.Key), row.Value));
            Assert.False(await db.SparePartConditionHistory.AnyAsync(row => qcIds.Contains(row.EquipmentId) && row.Source == "registerAdd"));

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
                using var report = JsonDocument.Parse(row.ValidationReportJson);
                var qc = row.EquipmentCode.StartsWith("QC", StringComparison.Ordinal);
                // Repair-U2aa (D-513): a QC already bound to version 1 (QC01) or version 2 (QC02) keeps its active binding and history.
                // Repair-U2ae (D-544): new demo QC bindings are made on version 3 and moved to version 4 after the workbook import with
                // the Admin default binding: every workbook-list part has a model part (130 list.* parts by key, 30 alias parts).
                var version = !qc ? 1 : row.EquipmentCode switch { "QC01" => 1, "QC02" => 2, _ => 4 };
                Assert.Equal(version, row.Version);
                Assert.Equal(qc ? 19 : 9, report.RootElement.GetProperty("hotspots").GetInt32());
                if (version == 4)
                {
                    Assert.True(report.RootElement.GetProperty("ok").GetBoolean());
                    Assert.Equal((30, 0, 0), (report.RootElement.GetProperty("aliasMappings").GetInt32(),
                        report.RootElement.GetProperty("workbookNoVisual").GetInt32(), report.RootElement.GetProperty("unaccountedCount").GetInt32()));
                    return;
                }
                Assert.Equal(qc ? 388 : 291, report.RootElement.GetProperty("exactKeyProposals").GetInt32());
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
    public async Task Qc_import_keeps_seeded_job_installation_and_history_available_for_the_next_replacement()
    {
        if (!OperatingSystem.IsWindows()) { Assert.Skip("The FAC demo image processor needs Windows."); return; }
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        db.Database.SetCommandTimeout(TimeSpan.FromMinutes(2));
        var storage = Directory.CreateTempSubdirectory("eq-u2r2-test-");
        try
        {
            var source = await File.ReadAllBytesAsync(P06Database.Ref("assets/demo/u1-records.json"));
            await new DemoSeeder(db, Clock, new FileSystemFileStore(storage.FullName)).SeedAsync(source, P06Database.RepoRoot, "u2r2-test", default);
            var qc = await database.EquipmentIdAsync("QC01");
            var motor = await db.PartPositions.AsNoTracking().SingleAsync(p => p.EquipmentId == qc && p.SemanticKey == "hoist.drive.motor.a");
            Assert.Equal("Motor 2", motor.DisplayName);
            Assert.NotNull(motor.ComponentWorkbookRow);
            var job = await db.Jobs.AsNoTracking().SingleAsync(j => j.EquipmentId == qc && j.PartPositionId == motor.Id && j.WorkStatus == "completed");
            var installed = await db.Installations.AsNoTracking().SingleAsync(i => i.PartPositionId == motor.Id && i.State == "open");
            Assert.Equal(installed.Id, await db.SparePartConditions.Where(r => r.PartPositionId == motor.Id).Select(r => r.CurrentInstallationId).SingleAsync());

            // Simulate the earlier import that replaced the current row but left the installation open.
            await db.SparePartConditions.Where(r => r.PartPositionId == motor.Id).ExecuteUpdateAsync(update => update
                .SetProperty(r => r.CurrentInstallationId, (Guid?)null).SetProperty(r => r.LastSource, "qcWorkbook")
                .SetProperty(r => r.Condition, (string?)null).SetProperty(r => r.ReplacedOn, (DateOnly?)null)
                .SetProperty(r => r.Brand, "Previous workbook brand"));
            var importer = new QcPartImporter(db, Clock);
            Assert.Equal("imported", (await importer.ImportAsync(default)).Outcome);
            Assert.Equal("unchanged", (await importer.ImportAsync(default)).Outcome);

            var work = await Work.StartAsync(database);
            await using var host = work.Factory;
            var path = $"{Work.A}/equipment/{qc}/positions/{motor.Id}/spare-part";
            var before = await work.Api.Ok(work.Api.Get($"{path}/history"));
            var current = before.GetProperty("current");
            Assert.Equal(installed.Id, current.GetProperty("currentInstallationId").GetGuid());
            Assert.Equal(installed.Manufacturer, current.GetProperty("brand").GetString());
            Assert.Contains(before.GetProperty("history").EnumerateArray(), entry => entry.GetProperty("job").ValueKind == JsonValueKind.Object
                && entry.GetProperty("job").GetProperty("id").GetGuid() == job.Id);
            var replacement = await work.Api.Post($"{path}/record-replacement", new { version = current.GetProperty("version").GetString(),
                expectedCurrentInstallationId = installed.Id, replacedOn = Work.Today, itemDescription = "Review-fix replacement motor" });
            Assert.True(replacement.Status == HttpStatusCode.OK, replacement.Body.ToString());
            Assert.NotEqual(installed.Id, replacement.Body.GetProperty("currentInstallationId").GetGuid());
            var after = await work.Api.Ok(work.Api.Get($"{path}/history"));
            Assert.Equal("registerReplacement", after.GetProperty("history")[0].GetProperty("source").GetString());
            Assert.Contains(after.GetProperty("history").EnumerateArray(), entry => entry.GetProperty("job").ValueKind == JsonValueKind.Object
                && entry.GetProperty("job").GetProperty("id").GetGuid() == job.Id);

            var retired = await (from j in db.Jobs.AsNoTracking()
                                 join p in db.PartPositions.AsNoTracking() on j.PartPositionId equals p.Id
                                 where p.State == PositionStates.Deactivated
                                 orderby j.Number
                                 select new { JobId = j.Id, Position = p }).FirstAsync();
            var detail = await work.Api.Ok(work.Api.Get($"{Work.A}/jobs/{retired.JobId}"));
            var target = detail.GetProperty("target");
            Assert.Equal(retired.Position.Id, target.GetProperty("partPositionId").GetGuid());
            Assert.Equal(PositionStates.Deactivated, target.GetProperty("partState").GetString());
            var read = await work.Api.Ok(work.Api.Get($"{Work.A}/equipment/{retired.Position.EquipmentId}/current-state/technical?scope=part&targetId={retired.Position.Id}"));
            Assert.True(read.GetProperty("readOnly").GetBoolean());

            var admin = await database.AddUserAsync(EqRoles.Admin);
            var rtg = await database.EquipmentIdAsync("RTG01");
            var bound = await (from p in db.PartPositions.AsNoTracking()
                               join binding in db.SceneBindingEntries.AsNoTracking() on p.Id equals binding.PartPositionId
                               where p.EquipmentId == rtg && p.State == PositionStates.Active && p.PositionKind == PositionKinds.Serialized && p.IsMajorSparePart
                               orderby p.SemanticKey
                               select new { PositionId = p.Id, BindingId = binding.Id, binding.NodeKey }).FirstAsync();
            var registerPath = $"{Work.A}/equipment/{rtg}/spare-parts";
            var legacyRegistration = await work.Api.Post(registerPath, new
            {
                positionId = bound.PositionId, sparePartTypeId = database.SpareTypeId, condition = "original", itemDescription = "Existing bound RTG spare",
            });
            Assert.Equal(HttpStatusCode.UnprocessableEntity, legacyRegistration.Status);
            Assert.Equal("validation_failed", HttpApi.Code(legacyRegistration.Body));
            Assert.True(await db.SceneBindingEntries.AnyAsync(binding => binding.Id == bound.BindingId && binding.PartPositionId == bound.PositionId && binding.NodeKey == bound.NodeKey));

            var rtgType = await db.EquipmentTypes.Where(t => t.Code == "RTG").Select(t => t.Id).SingleAsync();
            var hierarchyPath = $"{Work.A}/admin/equipment-types/{rtgType}/component-groups";
            var groups = await work.Api.Ok(work.Api.Get(hierarchyPath, admin));
            var assembly = groups.GetProperty("groups").EnumerateArray().First(g => g.GetProperty("level").GetInt32() == 2
                && g.GetProperty("legacySubCode").GetString() is not (null or "171"));
            var inheritedCode = assembly.GetProperty("legacySubCode").GetString();
            var subAssembly = await work.Api.Ok(work.Api.Post(hierarchyPath,
                new { parentId = assembly.GetProperty("id").GetGuid(), name = "Review sub assembly" }, asUser: admin));
            var subAssemblyId = subAssembly.GetProperty("id").GetGuid();
            Assert.Equal(inheritedCode, subAssembly.GetProperty("legacySubCode").GetString());

            var input = new { subAssemblyId, name = "Review collision motor", condition = "notRecorded" };
            var attempts = await Task.WhenAll(work.Api.Post(registerPath, input), work.Api.Post(registerPath, input));
            var created = Assert.Single(attempts, r => r.Status == HttpStatusCode.Created).Body.GetProperty("position");
            var conflict = Assert.Single(attempts, r => r.Status == HttpStatusCode.Conflict);
            Assert.Equal("duplicate_major_component", HttpApi.Code(conflict.Body));
            Assert.Equal(inheritedCode, created.GetProperty("subCode").GetString());
            var id = created.GetProperty("id").GetGuid();
            var scoped = await work.Api.Ok(work.Api.Get($"{Work.A}/spare-parts?equipmentId={rtg}&type=RTG&groupId={subAssemblyId}&q=collision"));
            Assert.Equal(id, Assert.Single(scoped.GetProperty("rows").EnumerateArray()).GetProperty("position").GetProperty("id").GetGuid());
            Assert.Equal(1, scoped.GetProperty("counts").GetProperty("notRecorded").GetInt32());
            var onlyPosition = await work.Api.Ok(work.Api.Get($"{Work.A}/spare-parts?equipmentId={rtg}&positionId={id}"));
            Assert.Equal(1, onlyPosition.GetProperty("counts").GetProperty("total").GetInt32());
            var all = await work.Api.Ok(work.Api.Get($"{Work.A}/spare-parts"));
            Assert.True(all.GetProperty("truncated").GetBoolean());
            Assert.Equal(1000, all.GetProperty("rows").GetArrayLength());
            var totals = new Dictionary<string, int> { ["total"] = 0, ["overdue"] = 0, ["dueSoon"] = 0, ["notRecorded"] = 0, ["ok"] = 0 };
            foreach (var type in new[] { "QC", "RTG", "ES" })
            {
                var typed = await work.Api.Ok(work.Api.Get($"{Work.A}/spare-parts?type={type}"));
                Assert.False(typed.GetProperty("truncated").GetBoolean());
                var rows = typed.GetProperty("rows");
                var rowCounts = rows.EnumerateArray().ToLookup(row => row.GetProperty("condition").ValueKind == JsonValueKind.Null
                    ? "notRecorded" : row.GetProperty("flag").GetString() ?? "ok");
                foreach (var category in totals.Keys.ToArray())
                {
                    var count = typed.GetProperty("counts").GetProperty(category).GetInt32();
                    Assert.Equal(category == "total" ? rows.GetArrayLength() : rowCounts[category].Count(), count);
                    totals[category] += count;
                }
            }
            Assert.True(totals["total"] > 1000);
            foreach (var (category, count) in totals)
                Assert.Equal(count, all.GetProperty("counts").GetProperty(category).GetInt32());

            var positionVersion = await db.PartPositions.Where(p => p.Id == id).Select(p => p.RowVersion).SingleAsync();
            var retire = await work.Api.Ok(work.Api.Post($"{Work.A}/admin/equipment/{rtg}/positions/{id}/deactivate",
                new { version = Versions.Token(positionVersion), reason = "Verify retired duplicate" }, asUser: admin));
            Assert.Equal("deactivated", retire.GetProperty("state").GetString());
            var retiredDuplicate = await work.Api.Post(registerPath, input);
            Assert.Equal(HttpStatusCode.Conflict, retiredDuplicate.Status);
            Assert.Equal("retired_major_component", HttpApi.Code(retiredDuplicate.Body));
            var hiddenInput = input with { name = "Review hidden motor" };
            await work.Api.Ok(work.Api.Post(registerPath, hiddenInput));
            await work.Api.Ok(work.Api.Put($"{hierarchyPath}/{subAssemblyId}", new { version = subAssembly.GetProperty("version").GetString(), active = false }, admin));
            var hiddenDuplicate = await work.Api.Post(registerPath, hiddenInput);
            Assert.Equal(HttpStatusCode.Conflict, hiddenDuplicate.Status);
            Assert.Equal("hidden_major_component", HttpApi.Code(hiddenDuplicate.Body));
            await CheckRtgUpgradeAsync(db, work, rtg, database.SpareTypeId);
        }
        finally { storage.Delete(recursive: true); }
    }

    private static async Task CheckRtgUpgradeAsync(EqDbContext db, Work work, Guid rtg, Guid sparePartTypeId)
    {
        const string key = "gantry.tyre.left.rear.outer";
        var tyre = await db.PartPositions.SingleAsync(p => p.EquipmentId == rtg && p.DisplayName == "Gantry tyre 01");
        Assert.Equal(key, tyre.SemanticKey);
        Assert.Equal(key, tyre.ComponentAnchorKey);
        var binding = await db.SceneBindingEntries.SingleAsync(e => e.PartPositionId == tyre.Id && e.NodeKey == key);
        var basePath = $"{Work.A}/equipment/{rtg}/positions";
        var path = $"{basePath}/{tyre.Id}/spare-part";
        var before = await work.Api.Ok(work.Api.Get($"{path}/history"));
        var events = before.GetProperty("history").EnumerateArray().ToArray();
        Assert.True(events.Length >= 2);
        var date = events[^1].GetProperty("after").GetProperty("fittedOn").GetString();
        Assert.NotNull(date);
        // Repair-U2ab (D-515), revised by Repair-U2ac (D-528): a replacement dated before the workbook's latest date needs a reason and
        // an approval (422 approval_reason_required with latestRecordedOn without one); on that date it is accepted directly and sorts
        // above the workbook event of the same day (history kept, same-day order by revision).
        var backdated = await work.Api.Post($"{path}/record-replacement", new
        {
            version = before.GetProperty("current").GetProperty("version").GetString(),
            replacedOn = date, itemDescription = "Backdated replacement to check same-day order",
        });
        Assert.Equal(((HttpStatusCode)422, "approval_reason_required"), (backdated.Status, HttpApi.Code(backdated.Body)));
        var latest = backdated.Body.GetProperty("latestRecordedOn").GetString();
        Assert.True(string.CompareOrdinal(latest, date) > 0);
        var replacement = await work.Api.Ok(work.Api.Post($"{path}/record-replacement", new
        {
            version = before.GetProperty("current").GetProperty("version").GetString(),
            replacedOn = latest, itemDescription = "Replacement on the workbook's latest date to check same-day order",
        }));
        var merged = (await work.Api.Ok(work.Api.Get($"{path}/history"))).GetProperty("history").EnumerateArray().ToArray();
        Assert.Equal("registerReplacement", merged[0].GetProperty("source").GetString());
        Assert.Equal(events.Select(e => e.GetProperty("id").GetGuid()), merged[1..].Select(e => e.GetProperty("id").GetGuid()));

        // Simulate the previous import's shape: the workbook ID owns the current and
        // historical records, and a retired fixture ID still owns the scene binding.
        await db.Entry(tyre).ReloadAsync();
        tyre.SemanticKey = $"major-component.{tyre.Id:N}";
        tyre.ComponentAnchorKey = null;
        await db.SaveChangesAsync();
        var legacy = new PartPosition
        {
            Id = Guid.CreateVersion7(), EquipmentId = rtg, MainInstanceId = tyre.MainInstanceId, SubInstanceId = tyre.SubInstanceId,
            SemanticKey = key, DisplayName = "Legacy left rear outer tyre", State = PositionStates.Active,
            CreatedUtc = tyre.CreatedUtc, ConfirmedUtc = tyre.ConfirmedUtc, IsMajorSparePart = true, SparePartTypeId = sparePartTypeId,
        };
        db.PartPositions.Add(legacy);
        binding.PartPositionId = legacy.Id;
        var demoProfile = await db.UserProfiles.Where(p => p.PortalSubjectId == new Guid("b8dc49e4-80b2-4a85-a4c5-706ed1c9d54b"))
            .Select(p => p.ProfileId).SingleAsync();
        db.SparePartConditions.Add(new SparePartCondition
        {
            PartPositionId = legacy.Id, EquipmentId = rtg, Condition = "original", Brand = "Fixture brand",
            Revision = 1, LastSource = "registerAdd", UpdatedUtc = Clock.UtcNow, UpdatedByProfileId = demoProfile,
        });
        db.SparePartConditionHistory.Add(new SparePartConditionHistory
        {
            Id = Guid.CreateVersion7(), PartPositionId = legacy.Id, EquipmentId = rtg, Revision = 1,
            Source = "registerAdd", OccurredUtc = Clock.UtcNow, ActorProfileId = demoProfile,
        });
        await db.SaveChangesAsync();
        var importer = new RtgPartImporter(db, Clock);
        Assert.Equal("imported", (await importer.ImportAsync(default)).Outcome);
        Assert.Equal("unchanged", (await importer.ImportAsync(default)).Outcome);
        Assert.Equal(tyre.Id, await db.SceneBindingEntries.Where(e => e.Id == binding.Id).Select(e => e.PartPositionId).SingleAsync());
        Assert.Equal(key, await db.PartPositions.Where(p => p.Id == tyre.Id).Select(p => p.ComponentAnchorKey).SingleAsync());
        Assert.Equal(PositionStates.Deactivated, await db.PartPositions.Where(p => p.Id == legacy.Id).Select(p => p.State).SingleAsync());
        var cleared = await db.SparePartConditions.AsNoTracking().SingleAsync(c => c.PartPositionId == legacy.Id);
        Assert.Null(cleared.Condition);
        Assert.Null(cleared.Brand);
        Assert.Equal(1, cleared.Revision);
        var repeated = await work.Api.Ok(work.Api.Get($"{path}/history"));
        Assert.Equal(merged.Select(e => e.GetProperty("id").GetGuid()),
            repeated.GetProperty("history").EnumerateArray().Select(e => e.GetProperty("id").GetGuid()));
        Assert.Equal(replacement.GetProperty("currentInstallationId").GetGuid(),
            repeated.GetProperty("current").GetProperty("currentInstallationId").GetGuid());

        // Recreate the missing condition row left by the old import after an Admin
        // reactivates the position. The existing revision still belongs to it.
        await db.SparePartConditions.Where(c => c.PartPositionId == legacy.Id).ExecuteDeleteAsync();
        await db.PartPositions.Where(p => p.Id == legacy.Id).ExecuteUpdateAsync(p => p.SetProperty(x => x.State, PositionStates.Active));
        var reactivated = await work.Api.Ok(work.Api.Post($"{basePath}/{legacy.Id}/spare-part/record-replacement", new
        {
            replacedOn = Work.Today, itemDescription = "Replacement after reactivation",
        }));
        Assert.Equal(2, reactivated.GetProperty("revision").GetInt32());
    }

    [Fact]
    public async Task Rtg_without_workbook_rows_can_register_an_existing_position()
    {
        await using var database = new P07Database();
        await database.InitializeAsync();
        database.RequireDb();
        await using var db = database.NewContext();
        var rtg = await database.EquipmentIdAsync("RTG01");
        var fleet = new FleetAdmin(db, Clock);
        var definition = await db.SubMechanismDefinitions.Where(s => s.Code == "044").Select(s => s.Id).SingleAsync();
        var chain = await fleet.AddMechanismInstanceAsync(Actor, rtg, new AddMechanismInstance(definition, "Review fixture"), default);
        var subId = JsonSerializer.SerializeToElement(chain.Body, JsonOptions).GetProperty("instanceId").GetGuid();
        var added = await fleet.AddPositionAsync(Actor, rtg, new AddPosition("Legacy RTG spare", subId, "review.rtg.spare",
            PositionKinds.Serialized, "ea", 1, null, null), default);
        var positionId = JsonSerializer.SerializeToElement(added.Body, JsonOptions).GetProperty("id").GetGuid();
        await fleet.ConfirmPositionsAsync(Actor, rtg, new ConfirmPositions([positionId]), default);

        var work = await Work.StartAsync(database);
        await using var host = work.Factory;
        var path = $"{Work.A}/equipment/{rtg}";
        var items = await work.Api.Ok(work.Api.Get($"{Work.A}/equipment?type=RTG"));
        Assert.False(items.GetProperty("items").EnumerateArray().Single(e => e.GetProperty("id").GetGuid() == rtg)
            .GetProperty("usesWorkbookRegister").GetBoolean());
        var saved = await work.Api.Ok(work.Api.Post($"{path}/spare-parts", new
        {
            positionId, sparePartTypeId = database.SpareTypeId, condition = "original", itemDescription = "Legacy RTG spare",
        }));
        var current = await work.Api.Ok(work.Api.Get($"{path}/current-state/spare-parts?scope=equipment"));
        var jobs = await work.Api.Ok(work.Api.Get($"{Work.A}/spare-parts?equipmentId={rtg}"));
        var tree = await work.Api.Ok(work.Api.Get($"{path}/hierarchy"));
        Assert.Equal(positionId, tree.GetProperty("workbook")[0].GetProperty("groups")[0].GetProperty("groups")[0].GetProperty("items")[0]
            .GetProperty("positionId").GetGuid());
        foreach (var row in new[] { saved, current.GetProperty("rows")[0], jobs.GetProperty("rows")[0] })
            Assert.Equal(positionId, row.GetProperty("position").GetProperty("id").GetGuid());
        Assert.Equal(saved.GetProperty("position").GetProperty("subAssemblyId").GetGuid(),
            jobs.GetProperty("rows")[0].GetProperty("position").GetProperty("subAssemblyId").GetGuid());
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
        // Repair-U2aa: QC02 is prebound to the earlier scene version 2 (same keys as version 1) to prove that the demo seed keeps it.
        const string versionTwo = "artifacts/models/cict-j526a-sts-scene/2";
        var registeredTwo = await new SceneRegistrar(db, Clock).RegisterAsync(P06Database.Ref(versionTwo), versionTwo, "legacy-test", default);
        Assert.Equal(SceneVersionStatuses.Validated, registeredTwo.Status);
        var versionTwoId = await (from v in db.SceneModelVersions join m in db.SceneModels on v.SceneModelId equals m.Id
                                  where m.Code == "cict-j526a-sts-scene" && v.Version == 2 select v.Id).SingleAsync();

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
            var outcome = await bindings.ValidateAsync(Actor, row.Id, new ValidateBinding(code == "QC02" ? versionTwoId : version.Id, [], []), default);
            var binding = JsonSerializer.SerializeToElement(outcome.Body, JsonOptions);
            await bindings.ActivateAsync(Actor, row.Id, new ActivateBinding(binding.GetProperty("bindingId").GetGuid(), binding.GetProperty("version").GetString()), default);
        }
        return legacy;
    }
}
