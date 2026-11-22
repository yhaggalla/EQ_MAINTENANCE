using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record FixtureReport(Guid BatchId, string Outcome, IReadOnlyList<string> Equipment, IReadOnlyDictionary<string, int> PositionsPerEquipment,
    bool SharedPositionIds, IReadOnlyList<string> Steps);

/// <summary>
/// Development/test fixture set (DATA_CONTRACT s12 seed-fixtures). Disposable databases only: the AdminCli proves the target
/// with DisposableGuard before calling this. Every equipment row is conspicuously synthetic (codes SYN-*, names "(synthetic
/// fixture)") with DataOrigin developmentFixture and a deliberately authored manual status; no real equipment code, fleet count,
/// serial, commissioning date or work history is invented. Two QCs share the J526A template and geometry but receive distinct
/// position IDs. When the J526A family is not yet active, the seeder performs the documented Admin template workflow on the
/// disposable database (generate from the registered scene, mark the manifest's classified subs applicable, confirm, activate).
/// Never part of a reference import or a release migration.
/// </summary>
public sealed class FixtureSeeder(EqDbContext db, IClock clock)
{
    public static readonly IReadOnlyList<(string Code, string Type, string Name, string Status, string? Reason, bool Bind)> Set =
    [
        ("SYN-QC01", "QC", "Synthetic QC 01 (synthetic fixture)", OperationalStatuses.ReadyForOps, null, true),
        ("SYN-QC02", "QC", "Synthetic QC 02 (synthetic fixture)", OperationalStatuses.Isolated, "Synthetic fixture: isolated for development tests", true),
        ("SYN-QC03", "QC", "Synthetic QC 03, no model (synthetic fixture)", OperationalStatuses.ReadyForOps, null, false),
        ("SYN-RTG01", "RTG", "Synthetic RTG 01 (synthetic fixture)", OperationalStatuses.ReadyForOps, null, false),
        ("SYN-ES01", "ES", "Synthetic ES 01 (synthetic fixture)", OperationalStatuses.Isolated, "Synthetic fixture: isolated for development tests", false),
    ];

    public async Task<FixtureReport> SeedAsync(string runBy, CancellationToken ct)
    {
        var started = clock.UtcNow;
        var steps = new List<string>();
        var actor = Actors.System("fixture-seed");
        var fleet = new FleetAdmin(db, clock);
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            steps.Clear();
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            if (await db.Equipment.AnyAsync(e => e.DataOrigin == DataOrigins.DevelopmentFixture, ct))
            {
                var existing = await ReportAsync(started, runBy, "noChange", ["fixture equipment already present; nothing changed"], ct);
                await tx.CommitAsync(ct);
                return existing;
            }
            var model = await db.EquipmentModels.SingleOrDefaultAsync(m => m.Code == ReferenceImporter.FamilyCode, ct)
                ?? throw new ImportRefusedException("Refused: run import-equipment-types, import-mechanisms, import-parameters and register-scene-version first.");
            if (model.Status != ModelStatuses.Active)
            {
                var version = await (from v in db.SceneModelVersions join s in db.SceneModels on v.SceneModelId equals s.Id
                                     where s.EquipmentModelId == model.Id && v.Status == SceneVersionStatuses.Validated
                                     orderby v.Version descending select v).FirstOrDefaultAsync(ct)
                    ?? throw new ImportRefusedException("Refused: no validated scene version of CICT-J526A-STS is registered.");
                var generated = await fleet.GenerateFromSceneAsync(actor, model.Id, new GenerateTemplates(version.Id), ct);
                steps.Add("generated draft templates from scene version " + version.Version + ": " + Json.Serialize(generated.Body));
                var usedSubs = await db.PositionTemplates.Where(t => t.EquipmentModelId == model.Id && t.Status == TemplateStatuses.Draft).Select(t => t.SubDefinitionId).Distinct().ToListAsync(ct);
                var existingApp = await db.ModelApplicabilities.AsNoTracking().Where(a => a.EquipmentModelId == model.Id)
                    .Select(a => new ApplicabilityEntryIn(a.SubDefinitionId, a.State, a.Note, a.SourceReference)).ToListAsync(ct);
                var entries = existingApp.Where(a => !usedSubs.Contains(a.SubDefinitionId!.Value)).ToList();
                entries.AddRange(usedSubs.Select(s => new ApplicabilityEntryIn(s, ApplicabilityStates.Applicable, "Development fixture: classified position nodes in the P03 manifest", "P03 manifest classification (fixture)")));
                await db.Entry(model).ReloadAsync(ct);
                await fleet.ReplaceApplicabilityAsync(actor, model.Id, new ReplaceApplicability(Versions.Token(model.RowVersion), entries), ct);
                steps.Add($"marked {usedSubs.Count} manifest-classified sub mechanisms applicable");
                var drafts = await db.PositionTemplates.Where(t => t.EquipmentModelId == model.Id && t.Status == TemplateStatuses.Draft).Select(t => t.Id).ToListAsync(ct);
                await fleet.ConfirmTemplatesAsync(actor, model.Id, new ConfirmTemplates(drafts), ct);
                steps.Add($"confirmed {drafts.Count} templates");
                await db.Entry(model).ReloadAsync(ct);
                await fleet.SetModelStatusAsync(actor, model.Id, ModelStatuses.Active, new VersionReason(Versions.Token(model.RowVersion), "Development fixture: reviewed template"), ct);
                steps.Add("activated CICT-J526A-STS");
            }
            var types = await db.EquipmentTypes.ToDictionaryAsync(t => t.Code, ct);
            var codes = new List<string>();
            foreach (var f in Set)
            {
                var created = await fleet.CreateEquipmentAsync(actor, new CreateEquipment(f.Code, f.Name, types[f.Type].Id, null, null, null, f.Status, f.Reason), ct, DataOrigins.DevelopmentFixture);
                codes.Add(f.Code);
                if (!f.Bind) continue;
                var e = await db.Equipment.SingleAsync(x => x.Code == f.Code, ct);
                await fleet.SetModelAssociationAsync(actor, e.Id, new ModelAssociation(Versions.Token(e.RowVersion), model.Id, "Development fixture association"), ct);
                await db.Entry(model).ReloadAsync(ct);
                await fleet.InstantiateAsync(actor, e.Id, new Instantiation(model.TemplateRevision, []), ct);
                var drafts = await db.PartPositions.Where(p => p.EquipmentId == e.Id && p.State == PositionStates.Draft).Select(p => p.Id).ToListAsync(ct);
                await fleet.ConfirmPositionsAsync(actor, e.Id, new ConfirmPositions(drafts), ct);
                steps.Add($"{f.Code}: instantiated and confirmed {drafts.Count} positions");
            }
            var report = await ReportAsync(started, runBy, "applied", steps, ct);
            await tx.CommitAsync(ct);
            return report;
        });
    }

    private async Task<FixtureReport> ReportAsync(DateTime started, string runBy, string outcome, List<string> steps, CancellationToken ct)
    {
        var fixtures = await db.Equipment.AsNoTracking().Where(e => e.DataOrigin == DataOrigins.DevelopmentFixture).OrderBy(e => e.Code).ToListAsync(ct);
        var ids = fixtures.Select(f => f.Id).ToList();
        var positions = await db.PartPositions.AsNoTracking().Where(p => ids.Contains(p.EquipmentId)).Select(p => new { p.Id, p.EquipmentId }).ToListAsync(ct);
        var perEquipment = fixtures.ToDictionary(f => f.Code, f => positions.Count(p => p.EquipmentId == f.Id));
        var shared = positions.GroupBy(p => p.Id).Any(g => g.Select(x => x.EquipmentId).Distinct().Count() > 1);
        var batch = new ReferenceImportBatch { Id = Guid.CreateVersion7(), Kind = "fixtures", SourceName = "FixtureSeeder (synthetic development set)", SourceSha256 = Hashing.Sha256Hex(Json.Serialize(Set)), Outcome = outcome, StartedUtc = started, CompletedUtc = clock.UtcNow, RunBy = runBy };
        var report = new FixtureReport(batch.Id, outcome, fixtures.Select(f => f.Code).ToList(), perEquipment, shared, [.. steps]);
        batch.ReportJson = Json.Serialize(report);
        db.ReferenceImportBatches.Add(batch);
        AuditLog.Add(db, null, clock.UtcNow, "import.fixtures", "ReferenceImportBatch", batch.Id.ToString(), after: new { outcome, equipment = report.Equipment.Count });
        await db.SaveChangesAsync(ct);
        return report;
    }
}
