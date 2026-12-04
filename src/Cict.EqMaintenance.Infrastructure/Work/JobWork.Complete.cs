using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

public sealed partial class JobWork
{
    private sealed record LineIn(int Index, PartPosition Position, PhysicalChange Change, DateOnly ReplacedOn, string? Note, string? ConditionRemarks)
    {
        public string Prefix => $"lines[{Index}]";
    }

    /// <summary>
    /// Field-level validation of new lines (s5.1 step 4): required fields, dates, duplicates, equipment scope, active positions,
    /// target subtree and kind/quantity. Nothing is written; a refusal rejects the whole request (JOB05).
    /// </summary>
    private async Task<List<LineIn>> ValidateLinesAsync(Job job, IReadOnlyList<CompleteLine> lines, DateOnly latestAllowed, IReadOnlyCollection<ReplacementLine> committed,
        string arrayName, CancellationToken ct)
    {
        var result = new List<LineIn>();
        if (lines.Count == 0) return result;
        var errors = new FieldErrors();
        var ids = new List<Guid>();
        for (var i = 0; i < lines.Count; i++)
        {
            if (lines[i].PartPositionId is not { } pid) { errors.Add($"{arrayName}[{i}].partPositionId", "Choose the specific main-part position."); continue; }
            if (ids.Contains(pid))
                throw new EqProblemException(422, "duplicate_position", "Two lines name the same position; record each position once per job.") { Errors = new Dictionary<string, string[]> { [$"{arrayName}[{i}].partPositionId"] = ["Duplicate position."] } };
            if (committed.FirstOrDefault(l => l.PartPositionId == pid) is { } existing)
                throw new EqProblemException(422, "duplicate_position", "This job already holds a committed line for that position; an Admin changes it through a correction.")
                { Errors = new Dictionary<string, string[]> { [$"{arrayName}[{i}].partPositionId"] = ["Already committed in this job."] }, Extensions = new Dictionary<string, object?> { ["existingLineId"] = existing.Id } };
            ids.Add(pid);
        }
        errors.ThrowIfAny();
        var positions = await db.PartPositions.Where(p => ids.Contains(p.Id)).ToListAsync(ct);
        var equipment = await db.Equipment.AsNoTracking().Where(e => positions.Select(p => p.EquipmentId).Contains(e.Id)).ToDictionaryAsync(e => e.Id, ct);
        var types = await db.EquipmentTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, t => t.Code, ct);
        for (var i = 0; i < lines.Count; i++)
        {
            var raw = lines[i];
            var prefix = $"{arrayName}[{i}]";
            var p = positions.SingleOrDefault(x => x.Id == raw.PartPositionId)
                ?? throw new EqProblemException(422, "target_not_in_equipment", "A line names a position that does not exist.") { Errors = new Dictionary<string, string[]> { [prefix + ".partPositionId"] = ["Unknown position."] } };
            var e = equipment[p.EquipmentId];
            var inScope = job.EquipmentId is { } jobEq ? p.EquipmentId == jobEq : types[e.EquipmentTypeId] == job.EquipmentTypeCode && e.Lifecycle == Lifecycles.Active;
            if (!inScope)
                throw new EqProblemException(422, "target_not_in_equipment", "A line names a position of equipment outside this job's scope.") { Errors = new Dictionary<string, string[]> { [prefix + ".partPositionId"] = ["Position of another equipment item."] } };
            if (p.State != PositionStates.Active)
                throw new EqProblemException(422, "position_not_active", "A line names a position that is not active.") { Errors = new Dictionary<string, string[]> { [prefix + ".partPositionId"] = ["Position not active."] } };
            if (!InTarget(job, p))
                throw new EqProblemException(422, "position_outside_job_target", "A line names a position outside the job's target.") { Errors = new Dictionary<string, string[]> { [prefix + ".partPositionId"] = ["Outside the job target."] } };
            var fe = new FieldErrors();
            var item = WorkText.Required(raw.ItemDescription, 500, prefix + ".itemDescription", fe, "Describe the installed item.");
            var manufacturer = WorkText.Clean(raw.Manufacturer, Rules.NameMax, prefix + ".manufacturer", fe);
            var model = WorkText.Clean(raw.ModelOrPartNumber, Rules.NameMax, prefix + ".modelOrPartNumber", fe);
            var serial = WorkText.Clean(raw.SerialNumber, 100, prefix + ".serialNumber", fe);
            var removedDesc = WorkText.Clean(raw.RemovedItemDescription, 500, prefix + ".removedItemDescription", fe);
            var removedSerial = WorkText.Clean(raw.RemovedItemSerial, 100, prefix + ".removedItemSerial", fe);
            var note = WorkText.Clean(raw.Note, 2000, prefix + ".note", fe);
            var remarks = WorkText.Clean(raw.ConditionRemarks, 2000, prefix + ".conditionRemarks", fe);
            if (raw.Quantity is null) fe.Add(prefix + ".quantity", "Quantity is required.");
            if (string.IsNullOrWhiteSpace(raw.Uom)) fe.Add(prefix + ".uom", "Unit is required.");
            fe.ThrowIfAny();
            var replaced = BusinessDate.Work(raw.ReplacedOn, prefix + ".replacedOn", Today);
            if (replaced > latestAllowed)
                throw new EqProblemException(422, "replacement_after_completion", "A replacement date is after the completion date.") { Errors = new Dictionary<string, string[]> { [prefix + ".replacedOn"] = [$"On or before {BusinessDate.Text(latestAllowed)}."] } };
            var mode = raw.Mode ?? InstallationEngine.Full;
            InstallationEngine.ValidateShape(p, mode, raw.Quantity!.Value, raw.Uom!.Trim(), raw.RemovedQuantity, raw.ExpectedCurrentInstallationId, prefix);
            var change = new PhysicalChange(p, mode, raw.ExpectedCurrentInstallationId, raw.RemovedQuantity, raw.RemovedItemKnown ?? false, removedDesc, removedSerial,
                item, manufacturer, model, serial, raw.Quantity.Value, raw.Uom.Trim(), replaced);
            result.Add(new LineIn(i, p, change, replaced, note, remarks));
        }
        return result;
    }

    /// <summary>
    /// Commits new lines: positions locked in ascending order (deadlock avoidance), then for each line the replacement line, its
    /// installation event and installation, and the spare-part register of a designated position (s5.1 steps 5-6a).
    /// </summary>
    /// <remarks>Repair-U2ac (D-528) / Repair-U2ac2 (D-534): <paramref name="allowBackdated"/> accepts a back-dated line (before the part's
    /// latest recorded date, not before an app event's date) with <paramref name="reason"/> (completion by an Admin, HOD or EQ Section
    /// Head; Admin correction); otherwise such a line is refused (409 out_of_order_installation).</remarks>
    private async Task<List<(ReplacementLine Line, InstallationEvent Event)>> CommitLinesAsync(ActorContext actor, Job job, List<LineIn> lines, DateTime now, Guid? correctionId, CancellationToken ct,
        bool allowBackdated = false, string? reason = null)
    {
        var done = new List<(ReplacementLine, InstallationEvent)>();
        if (lines.Count == 0) return done;
        await Locks.PositionsAsync(db, lines.Select(l => l.Position.Id), ct);
        foreach (var l in lines) await db.Entry(l.Position).ReloadAsync(ct); // the state as of the lock
        foreach (var l in lines)
        {
            var c = l.Change;
            var line = new ReplacementLine
            {
                Id = Guid.CreateVersion7(), JobId = job.Id, EquipmentId = l.Position.EquipmentId, PartPositionId = l.Position.Id, Mode = c.Mode,
                ExpectedCurrentInstallationId = c.ExpectedCurrentInstallationId, RemovedQuantity = c.RemovedQuantity, RemovedItemKnown = c.RemovedItemKnown,
                RemovedItemDescription = c.RemovedItemDescription, RemovedItemSerial = c.RemovedItemSerial, ItemDescription = c.ItemDescription, Manufacturer = c.Manufacturer,
                ModelOrPartNumber = c.ModelOrPartNumber, SerialNumber = c.SerialNumber, Quantity = c.Quantity, Uom = c.Uom, ReplacedOn = l.ReplacedOn, Note = l.Note,
                ConditionRemarks = l.ConditionRemarks, State = LineStates.Committed, CommittedUtc = now,
            };
            db.ReplacementLines.Add(line);
            await db.SaveChangesAsync(ct);
            var (ev, _) = await engine.ApplyAsync(c, EventKinds.Replacement, line.Id, null, actor, now, l.Prefix, ct, allowBackdated, reason);
            line.InstallationEventId = ev.Id;
            line.RemovedItemKnown = ev.RemovedItemKnown; line.RemovedItemDescription = ev.RemovedItemDescription; line.RemovedItemSerial = ev.RemovedItemSerial;
            AuditLog.Add(db, actor, now, "replacement.commit", "ReplacementLine", line.Id.ToString(), line.EquipmentId, reason: null,
                after: new { job = job.Number, position = line.PartPositionId, line.Mode, line.ItemDescription, line.SerialNumber, line.Quantity, line.Uom, replacedOn = BusinessDate.Text(line.ReplacedOn), eventId = ev.Id, correctionId });
            await db.SaveChangesAsync(ct);
            done.Add((line, ev));
        }
        faults.Inject("afterInstallations");
        foreach (var (l, (line, ev)) in lines.Zip(done))
            await engine.RecomputeAsync(l.Position, correctionId is null ? "jobCompletion" : "correction", actor, now, job.Id, line.Id, ev.Id, correctionId, null, l.ConditionRemarks, ct);
        faults.Inject("afterRegister");
        return done;
    }

    // ================================================================ complete (JOB01, JOB04-JOB08, JOB10, JOB11, SP02)
    /// <param name="backdate">Repair-U2ac2 A4 (D-534): the caller records EQ changes directly (Admin, HOD, EQ Section Head): a back-dated
    /// line is accepted with <see cref="CompleteJob.Reason"/>.</param>
    public async Task<CommandOutcome> CompleteAsync(ActorContext actor, Guid id, CompleteJob body, CancellationToken ct, bool backdate = false)
    {
        var job = await LoadAsync(id, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "A cancelled job cannot be completed.");
        if (job.WorkStatus == WorkStatuses.Completed)
            throw EqProblemException.Conflict("job_already_completed", $"Job {job.Number} is already completed.", await DetailAsync(job.Id, ct));
        await CheckVersionAsync(job, body.Version, ct);
        await RequireActiveScopeAsync(job, ct);
        var completedOn = BusinessDate.Work(body.CompletedOn, "completedOn", Today);
        var errors = new FieldErrors();
        var note = WorkText.Required(body.CompletionNote, Rules.NoteMax, "completionNote", errors, "A completion note is required.");
        errors.ThrowIfAny();
        if (job.ProgressUpdatedOn is { } last && completedOn < last)
            throw EqProblemException.Validation("completedOn", $"The completion date cannot be before the latest recorded progress ({BusinessDate.Text(last)}).");
        return await CompleteCoreAsync(actor, job, completedOn, note, body.Lines ?? [], ct, backdate, body.Reason);
    }

    private async Task<CommandOutcome> CompleteCoreAsync(ActorContext actor, Job job, DateOnly completedOn, string note, IReadOnlyList<CompleteLine> lines, CancellationToken ct,
        bool backdate = false, string? reason = null)
    {
        if (job.Kind == JobKinds.Repair && lines.Count > 0)
            throw EqProblemException.Unprocessable("lines_not_allowed_for_repair", "A repair job records no replacement lines; use a Replacement or Project job.");
        var committed = await CommittedLinesAsync(job.Id, ct);
        if (job.Kind == JobKinds.Replacement && lines.Count + committed.Count == 0)
            throw EqProblemException.Unprocessable("lines_required", "A replacement job needs at least one replacement line with its specific position.");
        var tooLate = committed.FirstOrDefault(l => l.ReplacedOn > completedOn);
        if (tooLate is not null)
            throw new EqProblemException(422, "replacement_after_completion", "A committed line of this job is dated after the completion date.") { Extensions = new Dictionary<string, object?> { ["lineId"] = tooLate.Id } };
        var parsed = await ValidateLinesAsync(job, lines, completedOn, committed, "lines", ct);

        var now = clock.UtcNow;
        var before = Fields(job);
        var done = await CommitLinesAsync(actor, job, parsed, now, null, ct, allowBackdated: backdate, string.IsNullOrWhiteSpace(reason) ? null : WorkText.Reason(reason));

        var from = job.WorkStatus;
        var previous = job.ProgressPercent;
        job.WorkStatus = WorkStatuses.Completed; job.CompletedOn = completedOn; job.CompletionNote = note; job.CompletedUtc = now; job.CompletedByProfileId = actor.ProfileId;
        job.ProgressPercent = 100; job.ProgressUpdatedOn = completedOn; job.ProgressNote = note; job.UpdatedUtc = now;
        Event(job, actor, now, "completed", from, WorkStatuses.Completed, note, completedOn, 100, previous);
        AuditLog.Add(db, actor, now, "job.complete", "Job", job.Id.ToString(), job.EquipmentId, before: before,
            after: new { completedOn = BusinessDate.Text(completedOn), completionNote = note, newLines = done.Select(d => d.Line.Id).ToList(), reusedCommittedLines = committed.Select(l => l.Id).ToList(), recompletion = job.ReopenCount > 0 });
        await TouchAsync(done.Select(d => (Guid?)d.Line.EquipmentId).Append(job.EquipmentId), now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }
}
