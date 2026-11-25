using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record FixtureReport(Guid BatchId, string Outcome, IReadOnlyList<string> Equipment, IReadOnlyDictionary<string, int> PositionsPerEquipment,
    bool SharedPositionIds, IReadOnlyList<string> Steps);

/// <summary>
/// Disposable U1 equipment register (DATA_CONTRACT s12). The AdminCli proves the target with DisposableGuard.
/// Each equipment row has developmentFixture origin and an explicit initial manual status.
/// Selected QCs share the J526A template and receive their own position IDs. Work records are seeded separately.
/// </summary>
public sealed class FixtureSeeder(EqDbContext db, IClock clock)
{
    // U2-C07 can expand this selection without changing the register or its equipment identities.
    private static readonly HashSet<string> J526aFixtures = ["QC01", "QC02"];
    private static readonly HashSet<string> InitiallyIsolated = ["QC02", "ES01"];
    private static readonly HashSet<string> LegacySet = ["QC01", "QC02", "QC03", "RTG01", "ES01"];
    private const string SourceName = "U1 development equipment register";
    internal const string SeedLock = "development-seed";

    public static readonly IReadOnlyList<(string Code, string Type, string Name, string Status, string? Reason, bool Bind)> Set =
        [.. RegisterRange("QC", 14), .. RegisterRange("RTG", 46), .. RegisterRange("ES", 7)];

    private static IEnumerable<(string, string, string, string, string?, bool)> RegisterRange(string type, int count)
    {
        for (var number = 1; number <= count; number++)
        {
            var code = FormattableString.Invariant($"{type}{number:D2}");
            var isolated = InitiallyIsolated.Contains(code);
            yield return (code, type, code, isolated ? OperationalStatuses.Isolated : OperationalStatuses.ReadyForOps,
                isolated ? "Isolated for a planned inspection" : null, J526aFixtures.Contains(code));
        }
    }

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
            await FacData.AppLockAsync(db, SeedLock, ct);
            if (await db.ReferenceImportBatches.AnyAsync(b => b.Kind == "fixtures" && b.SourceName == SourceName && b.Outcome == "applied", ct))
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
            var registration = new FleetAdmin(db, new FixtureRegistrationClock(clock.UtcNow.AddDays(-40)));
            foreach (var f in Set)
            {
                var legacy = LegacySet.Contains(f.Code)
                    ? await db.Equipment.SingleOrDefaultAsync(e => e.NormalizedCode == "SYN-" + f.Code
                        && e.EquipmentTypeId == types[f.Type].Id && e.DataOrigin == DataOrigins.DevelopmentFixture, ct)
                    : null;
                if (legacy is not null)
                {
                    await fleet.EditEquipmentAsync(actor, legacy.Id, new EditEquipment(Versions.Token(legacy.RowVersion),
                        f.Code, f.Name, legacy.SerialNumber, legacy.Manufacturer, BusinessDate.Text(legacy.CommissionedOn)), ct);
                    steps.Add($"{f.Code}: updated the previous fixture code in place");
                    continue;
                }
                await registration.CreateEquipmentAsync(actor, new CreateEquipment(f.Code, f.Name, types[f.Type].Id, null, null, null, f.Status, f.Reason), ct, DataOrigins.DevelopmentFixture);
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
        var codes = Set.Select(f => f.Code).ToArray();
        var rows = await db.Equipment.AsNoTracking().Where(e => codes.Contains(e.Code) && e.DataOrigin == DataOrigins.DevelopmentFixture).ToDictionaryAsync(e => e.Code, ct);
        var fixtures = codes.Where(rows.ContainsKey).Select(code => rows[code]).ToList();
        var ids = fixtures.Select(f => f.Id).ToList();
        var positions = await db.PartPositions.AsNoTracking().Where(p => ids.Contains(p.EquipmentId)).Select(p => new { p.Id, p.EquipmentId }).ToListAsync(ct);
        var perEquipment = fixtures.ToDictionary(f => f.Code, f => positions.Count(p => p.EquipmentId == f.Id));
        var shared = positions.GroupBy(p => p.Id).Any(g => g.Select(x => x.EquipmentId).Distinct().Count() > 1);
        var batch = new ReferenceImportBatch { Id = Guid.CreateVersion7(), Kind = "fixtures", SourceName = SourceName, SourceSha256 = Hashing.Sha256Hex(string.Join(",", codes)), Outcome = outcome, StartedUtc = started, CompletedUtc = clock.UtcNow, RunBy = runBy };
        var report = new FixtureReport(batch.Id, outcome, fixtures.Select(f => f.Code).ToList(), perEquipment, shared, [.. steps]);
        batch.ReportJson = Json.Serialize(report);
        db.ReferenceImportBatches.Add(batch);
        AuditLog.Add(db, null, clock.UtcNow, "import.fixtures", "ReferenceImportBatch", batch.Id.ToString(), after: new { outcome, equipment = report.Equipment.Count });
        await db.SaveChangesAsync(ct);
        return report;
    }

    private sealed record FixtureRegistrationClock(DateTime UtcNow) : IClock;
}
