using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Imports;

public sealed partial class DemoSeeder
{
    // These U1 positions have no identical semantic key in the scene. Create ordinary records-only positions.
    // In particular the old trolley wheel A/B labels do not establish a rail side on the reviewed model.
    private static readonly (string Equipment, string Key, string Sub, string Name, string Kind, string Unit, decimal? Quantity)[] LoosePositions =
    [
        ("QC01", "hoist.drive.gearbox.a", "011", "Main hoist gearbox A", "serialized", "ea", 1),
        ("QC02", "hoist.drive.gearbox.a", "011", "Main hoist gearbox A", "serialized", "ea", 1),
        ("QC01", "trolley.wheel.position.a", "021", "Trolley wheel position A", "serialized", "ea", 1),
        ("QC01", "trolley.wheel.position.b", "021", "Trolley wheel position B", "serialized", "ea", 1),
        ("QC02", "trolley.wheel.position.a", "021", "Trolley wheel position A", "serialized", "ea", 1),
        ("QC02", "trolley.wheel.position.b", "021", "Trolley wheel position B", "serialized", "ea", 1),
        ("QC02", "electrical.plc.main", "081", "Main PLC cabinet", "serialized", "ea", 1),
        ("RTG01", "gantry.tyre.set.a", "044", "Gantry tyre set A", "quantityLot", "tyre", 4),
        ("RTG01", "engine.main", "091", "Engine", "serialized", "ea", 1),
    ];

    private async Task ReplayEqAsync(SeedData data, Dictionary<string, Equipment> equipment, ReplayClock replayClock,
        ActorContext actor, DemoActors actors, DateTime started, DateOnly today, List<string> keys, CancellationToken ct)
    {
        replayClock.UtcNow = started.AddDays(-20);
        var fleet = new FleetAdmin(db, replayClock);
        var engine = new InstallationEngine(db);
        var register = new SparePartRegister(db, replayClock, engine);
        var evidence = new EvidenceWork(db, replayClock);
        var work = new JobWork(db, replayClock, engine, register, new NoCompletionFaults(), evidence);
        var approvals = new ApprovalWork(db, replayClock);
        var baseDates = new (string Code, DateOnly Date)[]
        {
            ("QC01", today.AddDays(50).AddMonths(-data.Spares.Single(s => s.Equipment == "QC01" && s.Position == "boom.rope.set.main").Life!.Value)),
            ("QC02", today.AddMonths(-88)),
            ("RTG01", today.AddMonths(-130)),
        };
        foreach (var (code, date) in baseDates)
        {
            var e = equipment[code];
            if (e.CommissionedOn is null)
                await fleet.EditEquipmentAsync(actor, e.Id, new EditEquipment(Versions.Token(e.RowVersion),
                    e.Code, e.Name, e.SerialNumber, e.Manufacturer, BusinessDate.Text(date)), ct);
        }

        await CreateLoosePositionsAsync(fleet, equipment, actor, ct);
        var positions = (await db.PartPositions.Where(p => p.State == PositionStates.Active).ToListAsync(ct))
            .ToDictionary(p => (p.EquipmentId, p.SemanticKey));
        var types = await db.SparePartTypes.ToDictionaryAsync(t => t.Code, t => t.Id, ct);
        foreach (var source in data.SpareTypes)
        {
            if (!types.ContainsKey(source.Code))
                types.Add(source.Code, FromOutcome<Guid>(await fleet.CreateSparePartTypeAsync(actor,
                    new CreateSparePartType(source.Code, source.Name, source.Life, null), ct), "id"));
        }
        foreach (var spare in data.Spares)
        {
            var id = equipment[spare.Equipment].Id;
            var pos = positions[(id, spare.Position)];
            var type = types[spare.Type];
            if (spare.Original is not { } item)
            {
                await fleet.SetPositionSparePartAsync(actor, id, pos.Id,
                    new PositionSparePart(Versions.Token(pos.RowVersion), true, type, spare.Life), ct);
                continue;
            }
            if (pos.PositionKind == PositionKinds.QuantityLot && pos.NominalQuantity is null && spare.Quantity is { } quantity)
                await fleet.EditPositionAsync(actor, id, pos.Id, new EditPosition(Versions.Token(pos.RowVersion),
                    pos.DisplayName, null, null, null, null, quantity, null), ct);
            await register.AddAsync(actor, id, new AddSparePart(pos.Id, type, spare.Life, "original", null,
                item.Description, item.Brand, item.PartNumber, item.Serial, spare.Remarks), ct);
        }

        var mains = await (from instance in db.MainMechanismInstances
                           join definition in db.MainMechanismDefinitions on instance.MainDefinitionId equals definition.Id
                           select new { instance.EquipmentId, definition.Code, instance.Id }).ToListAsync(ct);
        var subs = await (from instance in db.SubMechanismInstances
                          join definition in db.SubMechanismDefinitions on instance.SubDefinitionId equals definition.Id
                          select new { instance.EquipmentId, definition.Code, instance.Id }).ToListAsync(ct);
        var jobIds = new Dictionary<string, Guid>();
        foreach (var seed in data.Jobs)
        {
            var eqId = seed.Equipment is { } code ? equipment[code].Id : (Guid?)null;
            var target = seed.Level switch
            {
                "part" => new JobTargetIn("part", null, null, positions[(eqId!.Value, seed.Target!)].Id),
                "sub" => new JobTargetIn("sub", null, subs.Single(s => s.EquipmentId == eqId && s.Code == seed.Target).Id, null),
                "main" => new JobTargetIn("main", mains.Single(m => m.EquipmentId == eqId && m.Code == seed.Target).Id, null, null),
                _ => new JobTargetIn("equipment", null, null, null),
            };
            var create = new CreateJob(eqId, seed.EquipmentType, target, seed.Kind, seed.Title, seed.Description, seed.Priority,
                RelativeDate(today, seed.Planned), seed.Responsible, seed.State == "current" ? "current" : "pending");
            var author = seed.State == "cancelled" ? actors.EqHead : actor;
            var result = await work.CreateAsync(author, create, ct);
            var id = FromOutcome<Guid>(result, "id");
            var version = FromOutcome<string>(result, "version");
            jobIds.Add(seed.Key, id);
            if (seed.State == "cancelled")
            {
                var cancel = new JobVersionReason(version, seed.Reason);
                await RecordDemoApprovalAsync(approvals, author, "job.cancel", $"job:{id}", id, eqId, version, $"Cancel job: {seed.Title}",
                    new { isCancelled = false, workStatus = WorkStatuses.Pending }, cancel, cancel.Reason,
                    token => work.CancelAsync(author, id, cancel, false, token), ct);
            }
            if (seed.State != "completed") continue;

            var lines = new List<CompleteLine>();
            foreach (var line in seed.Lines)
            {
                var position = positions[(eqId!.Value, line.Position)];
                var current = await engine.NewestAsync(await engine.OpenAsync(position.Id, ct), ct);
                lines.Add(new CompleteLine(position.Id, InstallationEngine.Full, current?.Id, null,
                    false, null, null, line.Item.Description, line.Item.Brand,
                    line.Item.PartNumber, line.Item.Serial, line.Quantity, position.Uom, RelativeDate(today, line.Replaced), line.Note, null));
            }
            await work.CompleteAsync(actor, id, new CompleteJob(version, RelativeDate(today, seed.Complete), seed.Note, lines), ct);
        }

        await ReplayStatusesAsync(equipment, jobIds, replayClock, actor, actors.EqHead, started, ct);
        replayClock.UtcNow = started;
        var progress = await db.Jobs.SingleAsync(j => j.Id == jobIds["job-104"], ct);
        await work.ProgressAsync(actor, progress.Id, new JobProgress(Versions.Token(progress.RowVersion), 60,
            RelativeDate(today, 0), "Motor removed. Alignment check in progress.", []), ct);
        var project = await db.Jobs.SingleAsync(j => j.Id == jobIds["project-qc01"], ct);
        await work.ProgressAsync(actor, project.Id, new JobProgress(Versions.Token(project.RowVersion), 25,
            RelativeDate(today, 0), "Lighting survey complete.", []), ct);

        var corrected = await db.Jobs.SingleAsync(j => j.Id == jobIds["job-202"], ct);
        var lineToCorrect = await db.ReplacementLines.SingleAsync(l => l.JobId == corrected.Id, ct);
        var correction = new CorrectJob(Versions.Token(corrected.RowVersion),
            "Serial transcribed incorrectly from the nameplate photo.", null,
            [new LineAmendment(lineToCorrect.Id, Versions.Token(lineToCorrect.RowVersion), null, null, null,
                "DEMO-0017", null, null, null, null, null)], [], []);
        await RecordDemoApprovalAsync(approvals, actors.Admin, "job.correct", $"job:{corrected.Id}", corrected.Id, corrected.EquipmentId,
            Versions.Token(corrected.RowVersion), $"Correct job: {corrected.Number}", new { lineToCorrect.Id, lineToCorrect.SerialNumber },
            correction, correction.Reason, token => work.CorrectAsync(actors.Admin, corrected.Id, correction, token), ct);

        var notePosition = positions[(equipment["QC01"].Id, "hoist.drive.motor.a")];
        var spareRow = await db.SparePartConditions.SingleAsync(r => r.PartPositionId == notePosition.Id, ct);
        var amend = new AmendCurrent(Versions.Token(spareRow.RowVersion), null, null, "DEMO-HM-450-R2", null, "Part number corrected from the nameplate.");
        await RecordDemoApprovalAsync(approvals, actors.EqHead, "sparepart.amend", $"position:{notePosition.Id}", notePosition.Id, notePosition.EquipmentId,
            Versions.Token(spareRow.RowVersion), "Amend spare-part record", new { spareRow.ModelOrPartNumber }, amend, amend.Reason,
            token => register.AmendAsync(actors.EqHead, notePosition.EquipmentId, notePosition.Id, amend, token), ct);

        var document = Guid.CreateVersion7();
        var key = ProtectedFiles.EvidenceKey(document, started);
        using var photo = DemoImage(202, "Main hoist motor nameplate");
        var stored = await new ProtectedFiles(store).StoreUploadAsync(photo, "demo-nameplate.png", "image/png", UploadRules.Evidence(), key, ct);
        keys.Add(key);
        await evidence.AddAsync(actor, corrected.Id, document, stored, "Demo nameplate image", lineToCorrect.Id, ct);

        var technical = new TechnicalDataWork(db, replayClock);
        var modelId = equipment["QC01"].EquipmentModelId;
        foreach (var (parameter, value) in new[] { ("rail-gauge", "30"), ("trolley-speed", "244"), ("supply-frequency", "50") })
        {
            var record = new RecordTechnicalValue(modelId, parameter, value, "U1 drawing observation", "Demonstrate a reviewed technical value.", null);
            await RecordDemoApprovalAsync(approvals, actors.EqHead, "parameter.record", $"parameter:{modelId}:{parameter}", null, null, "none",
                $"Record technical value: {parameter}", null, record, record.Reason, token => technical.RecordAsync(actors.EqHead, record, token), ct);
        }
    }

    private async Task CreateLoosePositionsAsync(FleetAdmin fleet, Dictionary<string, Equipment> equipment,
        ActorContext actor, CancellationToken ct)
    {
        var definitions = await db.SubMechanismDefinitions.ToDictionaryAsync(s => s.Code, s => s.Id, ct);
        foreach (var source in LoosePositions)
        {
            var eqId = equipment[source.Equipment].Id;
            if (await db.PartPositions.AnyAsync(p => p.EquipmentId == eqId && p.SemanticKey == source.Key, ct)) continue;
            var defId = definitions[source.Sub];
            var subId = await db.SubMechanismInstances.Where(s => s.EquipmentId == eqId && s.SubDefinitionId == defId)
                .Select(s => (Guid?)s.Id).SingleOrDefaultAsync(ct);
            subId ??= FromOutcome<Guid>(await fleet.AddMechanismInstanceAsync(actor, eqId,
                new AddMechanismInstance(defId, "U1 development records"), ct), "instanceId");
            var position = await fleet.AddPositionAsync(actor, eqId, new AddPosition(source.Name, subId, source.Key,
                source.Kind, source.Unit, source.Quantity, "component", "U1 development records"), ct);
            await fleet.ConfirmPositionsAsync(actor, eqId, new ConfirmPositions([FromOutcome<Guid>(position, "id")]), ct);
        }
    }

    private static async Task RecordStatusAsync(StatusWork status, Equipment e, ReplayClock replayClock, ActorContext actor,
        DateTime at, string value, string reason, Guid? related, CancellationToken ct)
    {
        replayClock.UtcNow = at > e.CurrentStatusSinceUtc ? at : e.CurrentStatusSinceUtc.AddTicks(1);
        await status.ChangeAsync(actor, e.Id, new ChangeStatus(value, reason, related, e.CurrentStatusChangeId), ct);
    }

    private async Task ReplayStatusesAsync(Dictionary<string, Equipment> equipment, Dictionary<string, Guid> jobs,
        ReplayClock replayClock, ActorContext actor, ActorContext head, DateTime started, CancellationToken ct)
    {
        var status = new StatusWork(db, replayClock);
        var changes = new (string Code, int HoursAgo, string Status, string Reason, string? Job)[]
        {
            ("QC01", 52, OperationalStatuses.Isolated, "Isolated for planned component work", "job-104"),
            ("QC02", 264, OperationalStatuses.ReadyForOps, "Gantry bogie alignment verified", "job-204"),
            ("QC04", 5, OperationalStatuses.Isolated, "Isolated for technical investigation", "job-401"),
            ("QC06", 220, OperationalStatuses.Isolated, "Isolated for project work", "job-601"),
            ("RTG03", 8, OperationalStatuses.Isolated, "Isolated for investigation", "job-703"),
            ("RTG06", 18, OperationalStatuses.Isolated, "Isolated for component replacement", null),
            ("ES01", 70, OperationalStatuses.ReadyForOps, "Inspection complete", null),
            ("ES04", 30, OperationalStatuses.Isolated, "Isolated for hydraulic investigation", "job-801"),
        };
        foreach (var c in changes)
        {
            var e = equipment[c.Code];
            if (c.Status == e.CurrentStatus) continue;
            var related = c.Job is { } job ? jobs[job] : (Guid?)null;
            var at = started.AddHours(-c.HoursAgo);
            if (c.Status == OperationalStatuses.ReadyForOps && e.CurrentStatus == OperationalStatuses.Isolated)
            {
                replayClock.UtcNow = at > e.CurrentStatusSinceUtc ? at : e.CurrentStatusSinceUtc.AddTicks(1);
                var change = new ChangeStatus(c.Status, c.Reason, related, e.CurrentStatusChangeId);
                await RecordDemoApprovalAsync(new ApprovalWork(db, replayClock), head, "status.change", $"equipment:{e.Id}", e.Id, e.Id,
                    e.CurrentStatusChangeId?.ToString() ?? "none", $"Set Ready for OPS: {e.Code}", new { e.CurrentStatus, e.Lifecycle }, change, change.Reason,
                    token => status.ChangeAsync(head, e.Id, change, token), ct);
            }
            else await RecordStatusAsync(status, e, replayClock, actor, at, c.Status, c.Reason, related, ct);
        }
    }
}
