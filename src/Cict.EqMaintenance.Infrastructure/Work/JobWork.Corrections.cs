using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Work;

public sealed partial class JobWork
{
    /// <summary>
    /// One Admin correction (DATA_CONTRACT s5.3, JOB09, HIS03): one transaction, mandatory reason, one JobCorrection with every
    /// item's before/after, AuditEntry rows, and the register recomputed for designated positions. Prior values are kept: voided
    /// lines and events stay visible; a void is refused while a later installation exists, so a later replacement is never erased
    /// or overwritten. On a reopened (uncompleted) job only line amendments and voids are allowed.
    /// </summary>
    public async Task<CommandOutcome> CorrectAsync(ActorContext actor, Guid id, CorrectJob body, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "A cancelled job cannot be corrected.");
        var completed = job.WorkStatus == WorkStatuses.Completed;
        if (!completed && job.ReopenCount == 0) throw EqProblemException.Conflict("job_not_completed", "Only completed (or previously completed) work is corrected; edit open work instead.");
        var reason = WorkText.Reason(body.Reason);
        var amendments = body.LineAmendments ?? [];
        var voids = body.VoidLines ?? [];
        var adds = body.AddLines ?? [];
        if (!completed && (body.Job is not null || adds.Count > 0))
            throw EqProblemException.Conflict("job_not_completed", "A reopened job takes only line amendments and voids; re-complete it to add lines or change completion fields.");
        if (body.Job is null && amendments.Count == 0 && voids.Count == 0 && adds.Count == 0)
            throw EqProblemException.Validation("job", "Nothing to correct.");

        var now = clock.UtcNow;
        var items = new List<object>();
        var lines = await db.ReplacementLines.Where(l => l.JobId == job.Id).ToListAsync(ct);
        var touched = new HashSet<Guid>();
        foreach (var v in voids) touched.Add(Line(lines, v.LineId, "voidLines").PartPositionId);
        foreach (var a in amendments) touched.Add(Line(lines, a.LineId, "lineAmendments").PartPositionId);
        foreach (var a in adds) if (a.PartPositionId is { } pid) touched.Add(pid);
        await Locks.PositionsAsync(db, touched, ct);

        var number = (await db.JobCorrections.Where(c => c.JobId == job.Id).MaxAsync(c => (int?)c.Number, ct) ?? 0) + 1;
        var correction = new JobCorrection { Id = Guid.CreateVersion7(), JobId = job.Id, Number = number, Reason = reason, ActorProfileId = actor.ProfileId, OccurredUtc = now };
        db.JobCorrections.Add(correction);
        await db.SaveChangesAsync(ct);
        var registerPositions = new HashSet<Guid>();
        var correctedDates = new Dictionary<Guid, Guid>();

        // 1. voids (latest-event rule)
        foreach (var (v, i) in voids.Select((v, i) => (v, i)))
        {
            var line = Line(lines, v.LineId, "voidLines");
            CheckLineVersion(line, v.LineVersion, $"voidLines[{i}]");
            if (line.State != LineStates.Committed) throw EqProblemException.Conflict("version_conflict", "This line is already voided.");
            var ev = await db.InstallationEvents.SingleAsync(e => e.Id == line.InstallationEventId, ct);
            await engine.VoidAsync(ev, line.Mode == InstallationEngine.Partial, correction.Id, actor, now, reason, ct);
            line.State = LineStates.Voided;
            items.Add(new { entity = "ReplacementLine", id = line.Id, action = "void", before = new { state = LineStates.Committed }, after = new { state = LineStates.Voided, eventId = ev.Id } });
            AuditLog.Add(db, actor, now, "replacement.void", "ReplacementLine", line.Id.ToString(), line.EquipmentId, reason: reason, before: new { state = LineStates.Committed }, after: new { state = LineStates.Voided, correction = correction.Id });
            registerPositions.Add(line.PartPositionId);
            await db.SaveChangesAsync(ct);
        }

        // 2. job fields (completion date checked against the final line set below)
        var newCompletedOn = job.CompletedOn;
        var jobBefore = Fields(job);
        if (body.Job is { } jf)
        {
            var errors = new FieldErrors();
            if (jf.Title is not null) job.Title = WorkText.Required(jf.Title, Rules.NameMax, "job.title", errors, "The title cannot be empty.");
            if (jf.Description is not null) job.Description = WorkText.Clean(jf.Description, Rules.NoteMax, "job.description", errors);
            if (jf.Priority is not null) { if (jf.Priority is "low" or "normal" or "high") job.Priority = jf.Priority; else if (jf.Priority == "") job.Priority = null; else errors.Add("job.priority", "low, normal, high or empty."); }
            if (jf.PlannedOn is not null) job.PlannedOn = jf.PlannedOn == "" ? null : BusinessDate.Optional(jf.PlannedOn, "job.plannedOn");
            if (jf.ResponsiblePerson is not null) job.ResponsiblePerson = WorkText.Clean(jf.ResponsiblePerson, Rules.NameMax, "job.responsiblePerson", errors);
            if (jf.CompletionNote is not null) job.CompletionNote = WorkText.Required(jf.CompletionNote, Rules.NoteMax, "job.completionNote", errors, "The completion note cannot be empty.");
            if (jf.CompletedOn is not null) newCompletedOn = BusinessDate.Work(jf.CompletedOn, "job.completedOn", Today);
            if (jf.Kind is not null && !JobKinds.All.Contains(jf.Kind)) errors.Add("job.kind", "repair, replacement or project.");
            errors.ThrowIfAny();
        }

        // 3. line amendments
        foreach (var (a, i) in amendments.Select((a, i) => (a, i)))
        {
            var line = Line(lines, a.LineId, "lineAmendments");
            var prefix = $"lineAmendments[{i}]";
            CheckLineVersion(line, a.LineVersion, prefix);
            if (line.State != LineStates.Committed) throw EqProblemException.Validation(prefix + ".lineId", "A voided line cannot be amended; it stays in history as voided.");
            var ev = await db.InstallationEvents.SingleAsync(e => e.Id == line.InstallationEventId, ct);
            var installed = await db.Installations.SingleAsync(x => x.Id == ev.InstalledInstallationId, ct);
            var position = await db.PartPositions.SingleAsync(p => p.Id == line.PartPositionId, ct);
            var before = LineSnapshot(line);
            var fe = new FieldErrors();
            if (a.ItemDescription is not null) { line.ItemDescription = WorkText.Required(a.ItemDescription, 500, prefix + ".itemDescription", fe, "Cannot be empty."); installed.ItemDescription = line.ItemDescription; }
            if (a.Manufacturer is not null) { line.Manufacturer = WorkText.Clean(a.Manufacturer, Rules.NameMax, prefix + ".manufacturer", fe); installed.Manufacturer = line.Manufacturer; }
            if (a.ModelOrPartNumber is not null) { line.ModelOrPartNumber = WorkText.Clean(a.ModelOrPartNumber, Rules.NameMax, prefix + ".modelOrPartNumber", fe); installed.ModelOrPartNumber = line.ModelOrPartNumber; }
            if (a.SerialNumber is not null) { line.SerialNumber = WorkText.Clean(a.SerialNumber, 100, prefix + ".serialNumber", fe); installed.SerialNumber = line.SerialNumber; }
            if (a.Note is not null) line.Note = WorkText.Clean(a.Note, 2000, prefix + ".note", fe);
            if (a.RemovedItemDescription is not null || a.RemovedItemSerial is not null)
            {
                if (ev.RemovedInstallationId is not null) fe.Add(prefix + ".removedItemDescription", "The removed item is a tracked installation; amend that installation's own line instead.");
                if (a.RemovedItemDescription is not null) { line.RemovedItemDescription = WorkText.Clean(a.RemovedItemDescription, 500, prefix + ".removedItemDescription", fe); ev.RemovedItemDescription = line.RemovedItemDescription; }
                if (a.RemovedItemSerial is not null) { line.RemovedItemSerial = WorkText.Clean(a.RemovedItemSerial, 100, prefix + ".removedItemSerial", fe); ev.RemovedItemSerial = line.RemovedItemSerial; }
                line.RemovedItemKnown = ev.RemovedItemKnown = line.RemovedItemDescription is not null || line.RemovedItemSerial is not null;
            }
            fe.ThrowIfAny();
            if (a.ReplacedOn is not null)
            {
                var date = BusinessDate.Work(a.ReplacedOn, prefix + ".replacedOn", Today);
                var neighbours = await db.InstallationEvents.Where(e => e.PartPositionId == ev.PartPositionId && e.VoidedUtc == null && e.Id != ev.Id).ToListAsync(ct);
                var prev = neighbours.Where(e => e.Sequence < ev.Sequence && e.BusinessDate != null).OrderByDescending(e => e.Sequence).FirstOrDefault();
                var next = neighbours.Where(e => e.Sequence > ev.Sequence && e.BusinessDate != null).OrderBy(e => e.Sequence).FirstOrDefault();
                if ((prev is not null && date < prev.BusinessDate) || (next is not null && date > next.BusinessDate))
                    throw new EqProblemException(409, "out_of_order_installation", "The new date would move this replacement past a neighbouring event at the position.")
                    { Extensions = new Dictionary<string, object?> { ["previousDate"] = BusinessDate.Text(prev?.BusinessDate), ["nextDate"] = BusinessDate.Text(next?.BusinessDate) } };
                if (date != ev.BusinessDate) correctedDates[installed.Id] = ev.Id;
                line.ReplacedOn = date; ev.BusinessDate = date; installed.InstalledOn = date;
                foreach (var closed in await db.Installations.Where(x => x.ClosedByEventId == ev.Id).ToListAsync(ct)) closed.ClosedOn = date;
            }
            if (a.Quantity is { } q)
            {
                if (position.PositionKind == PositionKinds.Serialized) throw new EqProblemException(422, "quantity_invalid", "A serialized position always takes quantity 1.") { Errors = new Dictionary<string, string[]> { [prefix + ".quantity"] = ["Quantity 1 ea."] } };
                if (q <= 0 || decimal.Round(q, 3) != q) throw new EqProblemException(422, "quantity_invalid", "Quantity must be positive.") { Errors = new Dictionary<string, string[]> { [prefix + ".quantity"] = ["Positive, at most 3 decimals."] } };
                if (installed.State != InstallationStates.Open || installed.RemainingQuantity != installed.InstalledQuantity)
                    throw new EqProblemException(409, "later_installation_exists", "A later event consumed the lot this line installed; correct the later work first.");
                if (position.NominalQuantity is { } nominal)
                {
                    var openTotal = await db.Installations.Where(x => x.PartPositionId == position.Id && x.State == InstallationStates.Open && x.Id != installed.Id).SumAsync(x => x.RemainingQuantity, ct);
                    if (openTotal + q > nominal) throw new EqProblemException(422, "quantity_invalid", $"The known installed total would exceed the nominal {nominal} {position.Uom}.");
                }
                line.Quantity = q; installed.InstalledQuantity = q; installed.RemainingQuantity = q;
            }
            items.Add(new { entity = "ReplacementLine", id = line.Id, action = "amend", before, after = LineSnapshot(line) });
            AuditLog.Add(db, actor, now, "replacement.amend", "ReplacementLine", line.Id.ToString(), line.EquipmentId, reason: reason, before: before, after: LineSnapshot(line));
            registerPositions.Add(line.PartPositionId);
            await db.SaveChangesAsync(ct);
        }

        // 4. added lines (completed jobs only; same validation as completion, append-only)
        if (adds.Count > 0)
        {
            var committed = lines.Where(l => l.State == LineStates.Committed).ToList();
            var parsed = await ValidateLinesAsync(job, adds, newCompletedOn ?? Today, committed, "addLines", ct);
            var added = await CommitLinesAsync(actor, job, parsed, now, correction.Id, ct, allowBackdated: true, reason);
            foreach (var (line, ev) in added)
                items.Add(new { entity = "ReplacementLine", id = line.Id, action = "add", before = (object?)null, after = LineSnapshot(line) });
            lines.AddRange(added.Select(a => a.Line));
        }

        // 5. job kind and completion date against the final committed line set
        var remaining = lines.Where(l => l.State == LineStates.Committed).ToList();
        if (body.Job?.Kind is { } kind && kind != job.Kind)
        {
            if (kind == JobKinds.Repair && remaining.Count > 0) throw new EqProblemException(409, "job_has_committed_replacements", "Void the committed lines before the kind can become Repair.") { Extensions = new Dictionary<string, object?> { ["lines"] = remaining.Select(l => l.Id).ToList() } };
            if (kind == JobKinds.Replacement && remaining.Count == 0) throw EqProblemException.Unprocessable("lines_required", "A replacement job needs at least one committed line.");
            job.Kind = kind;
        }
        if (completed && job.Kind == JobKinds.Replacement && remaining.Count == 0)
            throw EqProblemException.Unprocessable("lines_required", "A completed replacement job keeps at least one committed line; change the kind or add the correct line in the same correction.");
        if (newCompletedOn is { } nc && remaining.FirstOrDefault(l => l.ReplacedOn > nc) is { } late)
            throw new EqProblemException(422, "replacement_after_completion", "A committed line is dated after the completion date.") { Extensions = new Dictionary<string, object?> { ["lineId"] = late.Id } };
        if (completed) job.CompletedOn = newCompletedOn;
        var jobAfter = Fields(job);
        if (body.Job is not null)
        {
            items.Add(new { entity = "Job", id = job.Id, action = "amend", before = jobBefore, after = jobAfter });
            AuditLog.Add(db, actor, now, "job.correct", "Job", job.Id.ToString(), job.EquipmentId, reason: reason, before: jobBefore, after: jobAfter);
        }

        // 6. register views of the touched designated positions
        foreach (var pid in registerPositions)
        {
            var p = await db.PartPositions.SingleAsync(x => x.Id == pid, ct);
            await engine.RecomputeAsync(p, "correction", actor, now, job.Id, null, null, correction.Id, reason, null, ct, correctedDates);
        }

        correction.ItemsJson = Json.Serialize(items);
        job.UpdatedUtc = now;
        Event(job, actor, now, "corrected", job.WorkStatus, job.WorkStatus, reason);
        AuditLog.Add(db, actor, now, "job.correction", "JobCorrection", correction.Id.ToString(), job.EquipmentId, reason: reason, after: new { correction.Number, items = items.Count });
        await TouchAsync(lines.Where(l => registerPositions.Contains(l.PartPositionId) || touched.Contains(l.PartPositionId)).Select(l => (Guid?)l.EquipmentId).Append(job.EquipmentId), now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, new { job = await DetailAsync(job.Id, ct), correction = new { id = correction.Id, number = correction.Number, reason, items } });
    }

    private static ReplacementLine Line(List<ReplacementLine> lines, Guid? id, string field) =>
        lines.SingleOrDefault(l => l.Id == id) ?? throw EqProblemException.Validation(field, "The line does not belong to this job.");

    private void CheckLineVersion(ReplacementLine line, string? version, string prefix)
    {
        if (string.IsNullOrWhiteSpace(version)) throw new EqProblemException(400, "version_required", "The line version is required.");
        byte[] token;
        try { token = Convert.FromBase64String(version); }
        catch (FormatException) { throw new EqProblemException(400, "version_required", "The line version is not valid."); }
        if (!token.AsSpan().SequenceEqual(line.RowVersion))
            throw EqProblemException.Conflict("version_conflict", $"Line {prefix} changed since you loaded it. Reload and review.");
        db.Entry(line).Property(x => x.RowVersion).OriginalValue = token;
    }

    private static object LineSnapshot(ReplacementLine l) => new
    {
        l.State, l.ItemDescription, l.Manufacturer, l.ModelOrPartNumber, l.SerialNumber, l.Note, l.RemovedItemKnown, l.RemovedItemDescription, l.RemovedItemSerial,
        replacedOn = BusinessDate.Text(l.ReplacedOn), l.Quantity, l.Uom, l.Mode,
    };
}
