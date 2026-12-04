using System.Runtime.Versioning;
using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Application.Provisioning;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Provisioning;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed record DemoSeedReport(string Outcome, DateOnly SeedDate, int Equipment, int StatusEvents,
    IReadOnlyDictionary<string, int> JobsByState, int SpareParts, IReadOnlyDictionary<string, int> SparesByDueState,
    IReadOnlyDictionary<string, int> SparesByCondition, int TechnicalValues, int EqEvidence,
    int FacJobs, int FacUpdates, int FacCompletedCycles, int FacHolds, int FacProofPhotos, int FacJobPictures)
{
    public int DemoHierarchyProfiles { get; init; }
    public IReadOnlyDictionary<string, int>? DemoApprovals { get; init; }
    public bool DemoApprovalHistoryRecorded { get; init; }
    public IReadOnlyDictionary<string, int>? SceneBindings { get; init; }
}

/// <summary>
/// Replays U1 data into a marked development database. The CLI owns the target guard.
/// Services keep the same rules and audit as their API callers. This replay owns a single locked transaction
/// and tracks its protected-file writes for cleanup if replay fails before the commit.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed partial class DemoSeeder(EqDbContext db, IClock clock, IFileStore store)
{
    private const string Kind = "fixtures";
    private const string SourceName = "U1 development records";
    private static readonly Guid Subject = new("b8dc49e4-80b2-4a85-a4c5-706ed1c9d54b");
    private static readonly JsonSerializerOptions SeedJson = new(JsonSerializerDefaults.Web);

    private sealed record SeedData(DemoJob[] Jobs, DemoSpareType[] SpareTypes, DemoSpare[] Spares, DemoFacJob[] Fac);
    private sealed record DemoJob(string Key, string? Equipment, string? EquipmentType, string Kind, string Title,
        string? Description, string? Priority, string? Responsible, int? Planned, int? Complete, string? Note,
        string State, string? Reason, string Level, string? Target, DemoLine[] Lines);
    private sealed record DemoLine(string Position, DemoItem Item, decimal Quantity, int Replaced, string? Note);
    private sealed record DemoItem(string Description, string? Brand, string? PartNumber, string? Serial);
    private sealed record DemoSpareType(string Code, string Name, int? Life);
    private sealed record DemoSpare(string Equipment, string Position, string Type, int? Life, DemoItem? Original, decimal? Quantity, string? Remarks);
    private sealed record DemoFacJob(int Row, int? Split, int? Due, string? Hold, bool Picture, DemoFacUpdate[] Updates);
    private sealed record DemoFacUpdate(string Kind, int Quantity, int Date, int RecordedMinutes, string? Note, int Photos, bool Completed);

    private sealed class ReplayClock(DateTime now) : IClock
    {
        public DateTime UtcNow { get; set; } = now;
    }

    private async Task<Dictionary<string, Equipment>> LoadFixturesAsync(CancellationToken ct)
    {
        var equipment = await db.Equipment.OrderBy(e => e.Code).ToDictionaryAsync(e => e.Code, ct);
        if (equipment.Count != FixtureSeeder.Set.Count || FixtureSeeder.Set.Any(f =>
                !equipment.TryGetValue(f.Code, out var e) || e.DataOrigin != DataOrigins.DevelopmentFixture || e.Lifecycle != Lifecycles.Active))
            throw new ImportRefusedException("Refused: seed-demo needs a dedicated database containing the 67 active development fixtures. Run seed-fixtures first.");
        return equipment;
    }

    public async Task<DemoSeedReport> SeedAsync(byte[] source, string root, string runBy, CancellationToken ct)
    {
        var data = JsonSerializer.Deserialize<SeedData>(source, SeedJson)
            ?? throw new ImportRefusedException("Refused: the U1 demo records are missing.");
        var started = clock.UtcNow;
        var today = BusinessDate.Of(started);
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await FacData.AppLockAsync(db, FixtureSeeder.SeedLock, ct);
            var equipment = await LoadFixturesAsync(ct);
            var recorded = await db.ReferenceImportBatches.AsNoTracking().SingleOrDefaultAsync(
                b => b.Kind == Kind && b.SourceName == SourceName && b.Outcome == "applied", ct);
            var saved = recorded is null ? null : JsonSerializer.Deserialize<DemoSeedReport>(recorded.ReportJson, SeedJson)!;
            if (saved is { DemoApprovalHistoryRecorded: true, SceneBindings: not null })
            {
                var changed = await ImportPartWorkbooksAsync(null, ct);
                if (changed)
                {
                    var reconciled = await ReportAsync(today, equipment.Count, ct);
                    saved = saved with { SpareParts = reconciled.SpareParts, SparesByDueState = reconciled.SparesByDueState, SparesByCondition = reconciled.SparesByCondition };
                    (await db.ReferenceImportBatches.SingleAsync(batch => batch.Id == recorded!.Id, ct)).ReportJson = Json.Serialize(saved);
                    await db.SaveChangesAsync(ct);
                }
                await tx.CommitAsync(ct);
                return changed ? saved : saved with { Outcome = "noChange" };
            }

            if (saved is null && (await db.Jobs.AnyAsync(ct) || await db.SparePartConditions.AnyAsync(ct) || await db.ParameterValues.AnyAsync(ct)
                || await db.FacJobs.AnyAsync(ct)))
                throw new ImportRefusedException("Refused: seed-demo needs a development database with no EQ work, spare records, recorded values or FAC jobs.");

            var keys = new List<string>();
            DemoSeedReport report;
            var step = "scene source preparation";
            try
            {
                if (saved?.SceneBindings is null) await PrepareSceneAssetsAsync(root, runBy, keys, ct);
                if (saved is not null)
                {
                    report = saved;
                    if (!saved.DemoApprovalHistoryRecorded)
                    {
                        step = "approval history backfill";
                        var seedProfile = await db.UserProfiles.AsNoTracking().SingleAsync(profile => profile.PortalSubjectId == Subject, ct);
                        var seed = new ActorContext(seedProfile.ProfileId, Subject, "seed-demo");
                        var demoActors = await EnsureDemoActorsAsync(seed, ct);
                        if (saved.DemoApprovals is null) await ReplayApprovalsAsync(demoActors, ct);
                        await BackfillDemoApprovalHistoryAsync(seed, demoActors, ct);
                        report = await WithDemoApprovalCountsAsync(report, demoActors, ct);
                    }
                    if (saved.SceneBindings is null)
                    {
                        step = "scene bindings";
                        report = report with { SceneBindings = await BindScenesAsync(equipment, ct) };
                    }
                    step = "part workbooks";
                    var imported = await ImportPartWorkbooksAsync(null, ct);
                    step = "scene version 4";
                    await MoveNewQcBindingsAsync(ct);
                    if (imported)
                    {
                        var reconciled = await ReportAsync(today, equipment.Count, ct);
                        report = report with { SpareParts = reconciled.SpareParts, SparesByDueState = reconciled.SparesByDueState, SparesByCondition = reconciled.SparesByCondition };
                    }
                    var batchRow = await db.ReferenceImportBatches.SingleAsync(batch => batch.Id == recorded!.Id, ct);
                    batchRow.ReportJson = Json.Serialize(report);
                }
                else
                {
                    step = "seed profile";
                    var replayClock = new ReplayClock(started.AddDays(-30));
                    var profile = await new UserProfileProvisioner(db, replayClock).ConvergeCoreAsync(
                        new DesiredProfile(Subject, null, 1, Hashing.Sha256Hex(SourceName), "eq-demo-seed", "EQ-DEMO-SEED",
                            "Demo records", null, [], false), "seed-demo", ct);
                    var actor = new ActorContext(profile.LocalUserId, Subject, "seed-demo");
                    step = "FAC replay";
                    await ReplayFacAsync(data.Fac, replayClock, actor, started, today, keys, ct);
                    step = "approval profiles";
                    var demoActors = await EnsureDemoActorsAsync(actor, ct);
                    step = "EQ replay";
                    await ReplayEqAsync(data, equipment, replayClock, actor, demoActors, started, today, keys, ct);
                    step = "approval examples";
                    await ReplayApprovalsAsync(demoActors, ct);
                    step = "scene bindings";
                    var sceneBindings = await BindScenesAsync(equipment, ct);
                    step = "part workbooks";
                    await ImportPartWorkbooksAsync(actor, ct);
                    step = "scene version 4";
                    await MoveNewQcBindingsAsync(ct);
                    report = await WithDemoApprovalCountsAsync(await ReportAsync(today, equipment.Count, ct), demoActors, ct);
                    report = report with { SceneBindings = sceneBindings };
                    var batch = new ReferenceImportBatch
                    {
                        Id = Guid.CreateVersion7(), Kind = Kind, SourceName = SourceName, SourceSha256 = Hashing.Sha256Hex(source),
                        Outcome = report.Outcome, ReportJson = Json.Serialize(report), StartedUtc = started, CompletedUtc = clock.UtcNow, RunBy = runBy,
                    };
                    db.ReferenceImportBatches.Add(batch);
                    AuditLog.Add(db, actor, clock.UtcNow, "import.demo", nameof(ReferenceImportBatch), batch.Id.ToString(), after: report);
                }
                await db.SaveChangesAsync(ct);
            }
            catch (Exception ex)
            {
                var files = new ProtectedFiles(store);
                foreach (var key in keys) await files.DiscardAsync(key);
                if (ex is EqProblemException problem)
                {
                    var fields = problem.Errors is { Count: > 0 } errors
                        ? $" ({string.Join(", ", errors.Keys)})" : "";
                    throw new ImportRefusedException($"Refused during {step}: {problem.Code}{fields}. {problem.Message}");
                }
                throw;
            }
            // After commit begins the server may have committed even if the client lost its connection.
            // The marker makes retries safe. Leave files intact if the commit result could not be observed.
            await tx.CommitAsync(ct);
            return report;
        });
    }

    private async Task<bool> ImportPartWorkbooksAsync(ActorContext? actor, CancellationToken ct)
    {
        var qc = await new QcPartImporter(db, clock).RunCoreAsync(actor, true, ct);
        var rtg = await new RtgPartImporter(db, clock).RunCoreAsync(actor, true, ct);
        return qc.Outcome != "unchanged" || rtg.Outcome != "unchanged";
    }

    private async Task<DemoSeedReport> ReportAsync(DateOnly today, int equipment, CancellationToken ct)
    {
        var states = await db.Jobs.GroupBy(j => j.IsCancelled ? "cancelled" : j.WorkStatus)
            .Select(g => new { State = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.State, x => x.Count, ct);
        var spareIds = await db.PartPositions.Where(p => p.IsMajorSparePart && p.State == PositionStates.Active).Select(p => p.Id).ToListAsync(ct);
        var register = new SparePartRegister(db, clock, new InstallationEngine(db));
        var rows = await register.RowsForPositionsAsync(spareIds, ct);
        var due = rows.GroupBy(r => r.Flag ?? "none").ToDictionary(g => g.Key, g => g.Count());
        var conditions = rows.GroupBy(r => r.Condition ?? "unrecorded").ToDictionary(g => g.Key, g => g.Count());
        return new DemoSeedReport("applied", today, equipment, await db.OperationalStatusChanges.CountAsync(ct), states,
            rows.Count, due, conditions, await db.ParameterValues.CountAsync(ct), await db.JobAttachments.CountAsync(ct),
            await db.FacJobs.CountAsync(ct), await db.FacProgressUpdates.CountAsync(u => u.Kind != FacUpdateKinds.ImportOpening, ct),
            await db.FacCycles.CountAsync(c => c.WorkState == FacWorkStates.Completed, ct), await db.FacJobs.CountAsync(j => j.IsOnHold, ct),
            await db.FacPhotos.CountAsync(p => p.Purpose == FacPhotoPurposes.Completion, ct),
            await db.FacPhotos.CountAsync(p => p.Purpose == FacPhotoPurposes.JobPicture, ct));
    }

    private static string? RelativeDate(DateOnly today, int? days) => BusinessDate.Text(days is { } n ? today.AddDays(n) : null);

    private static T FromOutcome<T>(CommandOutcome outcome, string property) =>
        JsonSerializer.SerializeToElement(outcome.Body, SeedJson).GetProperty(property).Deserialize<T>(SeedJson)!;
}
