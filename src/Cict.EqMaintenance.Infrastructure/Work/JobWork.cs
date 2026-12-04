using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Cict.EqMaintenance.Infrastructure.Work;

/// <summary>
/// EQ special jobs (DATA_CONTRACT s3.6, s4.1, s5; API_CONTRACT s4.7, s4.8; U1-C50 progress, U1-C51 type-wide scope, U1-C26 display).
/// Every command runs in one transaction through <see cref="CommandRunner"/>; locking commands take the job lock before the
/// idempotency re-check. No command here reads or writes the equipment operational status (J4, JOB02): status changes only
/// through <see cref="StatusWork"/>.
/// </summary>
public sealed partial class JobWork(EqDbContext db, IClock clock, InstallationEngine engine, SparePartRegister register, ICompletionFaultInjector faults, Files.EvidenceWork evidence)
{
    public DateOnly Today => BusinessDate.Today(clock);

    // ================================================================ loading and shared checks
    private async Task<Job> LoadAsync(Guid id, CancellationToken ct) =>
        await db.Jobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The special job was not found.");

    private async Task<object> CurrentAsync(Job job, CancellationToken ct)
    {
        await db.Entry(job).ReloadAsync(ct);
        return await DetailAsync(job.Id, ct);
    }

    private async Task CheckVersionAsync(Job job, string? version, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(version)) throw new EqProblemException(400, "version_required", "The job version is required.");
        byte[] token;
        try { token = Convert.FromBase64String(version); }
        catch (FormatException) { throw new EqProblemException(400, "version_required", "The job version is not valid."); }
        if (!token.AsSpan().SequenceEqual(job.RowVersion))
            throw EqProblemException.Conflict("version_conflict", $"Job {job.Number} was updated by another user. Reload and review.", await DetailAsync(job.Id, ct));
        db.Entry(job).Property(x => x.RowVersion).OriginalValue = token;
    }

    private async Task<Equipment?> EquipmentOfAsync(Job job, CancellationToken ct) =>
        job.EquipmentId is { } id ? await db.Equipment.SingleAsync(e => e.Id == id, ct) : null;

    /// <summary>Active equipment of the job's scope: the one equipment, or every active member of the type (U1-C51).</summary>
    private async Task<List<Equipment>> ScopeMembersAsync(Job job, CancellationToken ct)
    {
        if (job.EquipmentId is { } id) return await db.Equipment.Where(e => e.Id == id).ToListAsync(ct);
        var typeId = await db.EquipmentTypes.Where(t => t.Code == job.EquipmentTypeCode).Select(t => t.Id).SingleAsync(ct);
        return await db.Equipment.Where(e => e.EquipmentTypeId == typeId && e.Lifecycle == Lifecycles.Active).ToListAsync(ct);
    }

    private async Task RequireActiveScopeAsync(Job job, CancellationToken ct)
    {
        if (job.EquipmentId is not null && (await EquipmentOfAsync(job, ct))!.Lifecycle != Lifecycles.Active)
            throw EqProblemException.Conflict("equipment_retired", "The equipment is retired; its jobs accept no new work.");
    }

    private void Event(Job job, ActorContext actor, DateTime now, string kind, string? from, string? to, string? reason = null, DateOnly? businessDate = null, int? percent = null, int? previousPercent = null) =>
        db.JobStatusEvents.Add(new JobStatusEvent
        {
            Id = Guid.CreateVersion7(), JobId = job.Id, Kind = kind, FromStatus = from, ToStatus = to, Reason = reason, BusinessDate = businessDate,
            Percent = percent, PreviousPercent = previousPercent, ActorProfileId = actor.ProfileId, OccurredUtc = now,
        });

    private static object Fields(Job j) => new
    {
        j.Kind, j.Title, j.Description, j.Priority, plannedOn = BusinessDate.Text(j.PlannedOn), j.ResponsiblePerson, j.TargetLevel, j.MainInstanceId, j.SubInstanceId, j.PartPositionId,
        j.WorkStatus, completedOn = BusinessDate.Text(j.CompletedOn), j.CompletionNote, j.CompletedUtc, j.CompletedByProfileId, j.ProgressPercent,
        progressUpdatedOn = BusinessDate.Text(j.ProgressUpdatedOn), j.IsCancelled, j.ReopenCount, j.ShowOnDashboard,
    };

    private async Task TouchAsync(IEnumerable<Guid?> equipmentIds, DateTime now, CancellationToken ct)
    {
        var ids = equipmentIds.Where(i => i is not null).Select(i => i!.Value).Distinct().ToList();
        if (ids.Count == 0) return;
        foreach (var e in await db.Equipment.Where(e => ids.Contains(e.Id)).ToListAsync(ct)) e.LastActivityUtc = now; // fleet "last updated"; never the status
    }

    private Task<List<ReplacementLine>> CommittedLinesAsync(Guid jobId, CancellationToken ct) =>
        db.ReplacementLines.Where(l => l.JobId == jobId && l.State == LineStates.Committed).ToListAsync(ct);

    // ================================================================ target resolution (J1, ADM03, JOB03)
    private sealed record Target(string Level, Guid? Main, Guid? Sub, Guid? Part);

    private async Task<Target> ResolveTargetAsync(Guid? equipmentId, JobTargetIn? t, CancellationToken ct)
    {
        var level = t?.Level ?? TargetLevels.Equipment;
        if (!TargetLevels.All.Contains(level)) throw EqProblemException.Validation("target.level", "equipment, main, sub or part.");
        if (equipmentId is null)
        {
            if (level != TargetLevels.Equipment || t?.MainInstanceId is not null || t?.SubInstanceId is not null || t?.PartPositionId is not null)
                throw EqProblemException.Validation("target.level", "A type-wide job targets whole equipment.");
            return new Target(level, null, null, null);
        }
        var eq = equipmentId.Value;
        static EqProblemException NotIn(string what) => EqProblemException.Unprocessable("target_not_in_equipment", $"The {what} does not belong to this equipment.");
        switch (level)
        {
            case TargetLevels.Equipment:
                if (t?.MainInstanceId is not null || t?.SubInstanceId is not null || t?.PartPositionId is not null)
                    throw EqProblemException.Validation("target", "An equipment-level job has no component target.");
                return new Target(level, null, null, null);
            case TargetLevels.Main:
            {
                if (t?.SubInstanceId is not null || t?.PartPositionId is not null) throw EqProblemException.Validation("target", "A main-mechanism target has no sub or part.");
                var main = t?.MainInstanceId is { } mid ? await db.MainMechanismInstances.AsNoTracking().SingleOrDefaultAsync(m => m.Id == mid, ct) : throw EqProblemException.Validation("target.mainInstanceId", "Choose the main mechanism.");
                if (main is null || main.EquipmentId != eq) throw NotIn("main mechanism");
                await CheckMainAsync(main, ct);
                return new Target(level, main.Id, null, null);
            }
            case TargetLevels.Sub:
            {
                if (t?.PartPositionId is not null) throw EqProblemException.Validation("target", "A sub-mechanism target has no part.");
                var sub = t?.SubInstanceId is { } sid ? await db.SubMechanismInstances.AsNoTracking().SingleOrDefaultAsync(s => s.Id == sid, ct) : throw EqProblemException.Validation("target.subInstanceId", "Choose the sub mechanism.");
                if (sub is null || sub.EquipmentId != eq || (t!.MainInstanceId is { } m && m != sub.MainInstanceId)) throw NotIn("sub mechanism");
                await CheckSubAsync(sub, ct);
                return new Target(level, sub.MainInstanceId, sub.Id, null);
            }
            default:
            {
                var p = t?.PartPositionId is { } pid ? await db.PartPositions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == pid, ct) : throw EqProblemException.Validation("target.partPositionId", "Choose the part position.");
                if (p is null || p.EquipmentId != eq || (t!.SubInstanceId is { } s && s != p.SubInstanceId) || (t.MainInstanceId is { } m && m != p.MainInstanceId)) throw NotIn("part position");
                if (p.State != PositionStates.Active) throw EqProblemException.Unprocessable("position_not_active", "Only an active (confirmed) part position can be a job target.");
                await CheckSubAsync(await db.SubMechanismInstances.AsNoTracking().SingleAsync(x => x.Id == p.SubInstanceId, ct), ct);
                return new Target(level, p.MainInstanceId, p.SubInstanceId, p.Id);
            }
        }
    }

    private async Task CheckMainAsync(MainMechanismInstance main, CancellationToken ct)
    {
        if (main.State != InstanceStates.Active) throw EqProblemException.Unprocessable("target_inactive", "The main mechanism instance is deactivated.");
        var def = await db.MainMechanismDefinitions.AsNoTracking().SingleAsync(d => d.Id == main.MainDefinitionId, ct);
        if (!def.IsActive) throw EqProblemException.Unprocessable("definition_inactive", $"Main mechanism {def.Code} is inactive.");
    }

    private async Task CheckSubAsync(SubMechanismInstance sub, CancellationToken ct)
    {
        if (sub.State != InstanceStates.Active) throw EqProblemException.Unprocessable("target_inactive", "The sub mechanism instance is deactivated.");
        var def = await db.SubMechanismDefinitions.AsNoTracking().SingleAsync(d => d.Id == sub.SubDefinitionId, ct);
        if (def.IsReserved) throw EqProblemException.Unprocessable("reserved_definition", $"{def.Code} is a reserved definition.");
        if (!def.IsActive) throw EqProblemException.Unprocessable("definition_inactive", $"Sub mechanism {def.Code} is inactive.");
        await CheckMainAsync(await db.MainMechanismInstances.AsNoTracking().SingleAsync(m => m.Id == sub.MainInstanceId, ct), ct);
    }

    /// <summary>Is the position inside the job's target subtree (D-31)?</summary>
    private static bool InTarget(Job job, PartPosition p) => job.TargetLevel switch
    {
        TargetLevels.Main => p.MainInstanceId == job.MainInstanceId,
        TargetLevels.Sub => p.SubInstanceId == job.SubInstanceId,
        TargetLevels.Part => p.Id == job.PartPositionId,
        _ => true,
    };

    private sealed record CommonFields(string Kind, string Title, string? Description, string? Priority, DateOnly? PlannedOn, string? Responsible);

    private static CommonFields ReadFields(string? kind, string? title, string? description, string? priority, string? plannedOn, string? responsible)
    {
        var errors = new FieldErrors();
        if (kind is null || !JobKinds.All.Contains(kind)) errors.Add("kind", "repair, replacement or project.");
        var t = WorkText.Required(title, Rules.NameMax, "title", errors, "The title is required.");
        var d = WorkText.Clean(description, Rules.NoteMax, "description", errors);
        if (priority is not null && priority is not ("low" or "normal" or "high")) errors.Add("priority", "low, normal, high or empty.");
        var r = WorkText.Clean(responsible, Rules.NameMax, "responsiblePerson", errors);
        DateOnly? planned = null;
        try { planned = BusinessDate.Optional(plannedOn, "plannedOn"); } catch (EqProblemException) { errors.Add("plannedOn", "Use YYYY-MM-DD."); }
        if (planned is { } p && p < BusinessDate.Earliest) errors.Add("plannedOn", "The date cannot be before 2000-01-01.");
        errors.ThrowIfAny();
        return new CommonFields(kind!, t, d, priority, planned, r);
    }

    // ================================================================ create (JOB01, JOB03, U1-C51)
    public async Task ValidateCreateAsync(CreateJob body, CancellationToken ct) => await PrepareCreateAsync(body, ct);

    private async Task<(CommonFields Fields, string? TypeCode, Target Target)> PrepareCreateAsync(CreateJob body, CancellationToken ct)
    {
        var f = ReadFields(body.Kind, body.Title, body.Description, body.Priority, body.PlannedOn, body.ResponsiblePerson);
        if (body.InitialStatus is not (WorkStatuses.Pending or WorkStatuses.Current))
            throw EqProblemException.Validation("initialStatus", "pending or current.");
        if ((body.EquipmentId is null) == (body.EquipmentTypeCode is null))
            throw EqProblemException.Validation("equipmentId", "Choose one equipment item or one equipment type (all its active equipment).");
        string? typeCode = null;
        if (body.EquipmentId is { } eqId)
        {
            var e = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(x => x.Id == eqId, ct) ?? throw EqProblemException.Validation("equipmentId", "Unknown equipment.");
            if (e.Lifecycle != Lifecycles.Active) throw EqProblemException.Conflict("equipment_retired", "Retired equipment accepts no new jobs.");
        }
        else
        {
            var type = await db.EquipmentTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Code == body.EquipmentTypeCode, ct) ?? throw EqProblemException.Validation("equipmentTypeCode", "Unknown equipment type.");
            if (!type.IsActive) throw EqProblemException.Validation("equipmentTypeCode", "The equipment type is inactive.");
            if (!await db.Equipment.AnyAsync(x => x.EquipmentTypeId == type.Id && x.Lifecycle == Lifecycles.Active, ct))
                throw EqProblemException.Validation("equipmentTypeCode", "A type-wide job needs at least one active equipment item of that type.");
            typeCode = type.Code;
        }
        var target = await ResolveTargetAsync(body.EquipmentId, body.Target, ct);
        return (f, typeCode, target);
    }

    public async Task<CommandOutcome> CreateAsync(ActorContext actor, CreateJob body, CancellationToken ct)
    {
        var (f, typeCode, target) = await PrepareCreateAsync(body, ct);
        var now = clock.UtcNow;
        var seq = await NextJobNumberAsync(ct);
        var job = new Job
        {
            Id = Guid.CreateVersion7(), Number = $"EQJ-{BusinessDate.Of(now).Year}-{seq:D6}", EquipmentId = body.EquipmentId, EquipmentTypeCode = typeCode,
            TargetLevel = target.Level, MainInstanceId = target.Main, SubInstanceId = target.Sub, PartPositionId = target.Part,
            Kind = f.Kind, Title = f.Title, Description = f.Description, Priority = f.Priority, PlannedOn = f.PlannedOn, ResponsiblePerson = f.Responsible,
            WorkStatus = body.InitialStatus!, ProgressPercent = body.InitialStatus == WorkStatuses.Pending ? 0 : null, ShowOnDashboard = true,
            CreatedByProfileId = actor.ProfileId, CreatedUtc = now, UpdatedUtc = now,
        };
        db.Jobs.Add(job);
        await db.SaveChangesAsync(ct);
        Event(job, actor, now, "created", null, job.WorkStatus);
        AuditLog.Add(db, actor, now, "job.create", "Job", job.Id.ToString(), job.EquipmentId, after: Fields(job));
        await TouchAsync([job.EquipmentId], now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, await DetailAsync(job.Id, ct));
    }

    /// <summary>The next value of the eq.JobNumber sequence, read on the command's own connection and transaction.</summary>
    private async Task<long> NextJobNumberAsync(CancellationToken ct)
    {
        var conn = db.Database.GetDbConnection();
        await using var cmd = conn.CreateCommand();
        cmd.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();
        cmd.CommandText = "SELECT NEXT VALUE FOR [eq].[JobNumber]";
        return Convert.ToInt64(await cmd.ExecuteScalarAsync(ct), System.Globalization.CultureInfo.InvariantCulture);
    }

    // ================================================================ edit (JOB07, J6)
    public async Task<CommandOutcome> EditAsync(ActorContext actor, Guid id, EditJob body, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "A cancelled job cannot change.");
        if (job.WorkStatus == WorkStatuses.Completed) throw EqProblemException.Conflict("job_completed", "Completed work is changed only by an Admin correction.");
        await RequireActiveScopeAsync(job, ct);
        var f = ReadFields(body.Kind, body.Title, body.Description, body.Priority, body.PlannedOn, body.ResponsiblePerson);
        var target = await ResolveTargetAsync(job.EquipmentId, body.Target, ct);
        var committed = await CommittedLinesAsync(job.Id, ct);
        if (committed.Count > 0)
        {
            if (f.Kind == JobKinds.Repair)
                throw new EqProblemException(409, "job_has_committed_replacements", "This previously completed job holds committed replacement lines; its kind cannot become Repair.")
                { Extensions = new Dictionary<string, object?> { ["lines"] = committed.Select(l => l.Id).ToList() } };
            var probe = new Job { TargetLevel = target.Level, MainInstanceId = target.Main, SubInstanceId = target.Sub, PartPositionId = target.Part };
            var positions = await db.PartPositions.AsNoTracking().Where(p => committed.Select(l => l.PartPositionId).Contains(p.Id)).ToListAsync(ct);
            var outside = committed.Where(l => !InTarget(probe, positions.Single(p => p.Id == l.PartPositionId))).Select(l => l.Id).ToList();
            if (outside.Count > 0)
                throw new EqProblemException(409, "committed_lines_outside_target", "The new target would exclude positions that already hold committed lines of this job.")
                { Extensions = new Dictionary<string, object?> { ["lines"] = outside } };
        }
        var before = Fields(job);
        job.Kind = f.Kind; job.Title = f.Title; job.Description = f.Description; job.Priority = f.Priority; job.PlannedOn = f.PlannedOn; job.ResponsiblePerson = f.Responsible;
        job.TargetLevel = target.Level; job.MainInstanceId = target.Main; job.SubInstanceId = target.Sub; job.PartPositionId = target.Part;
        var now = clock.UtcNow;
        job.UpdatedUtc = now;
        Event(job, actor, now, "edited", job.WorkStatus, job.WorkStatus);
        AuditLog.Add(db, actor, now, "job.edit", "Job", job.Id.ToString(), job.EquipmentId, before: before, after: Fields(job));
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }

    // ================================================================ start / return to pending
    public Task LockAsync(Guid id, CancellationToken ct) => Locks.JobAsync(db, id, ct);

    public async Task<CommandOutcome> MoveAsync(ActorContext actor, Guid id, JobVersion body, string to, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "A cancelled job cannot change.");
        if (job.WorkStatus == WorkStatuses.Completed) throw EqProblemException.Conflict("job_completed", "Completed work is changed only by an Admin correction.");
        await RequireActiveScopeAsync(job, ct);
        var from = to == WorkStatuses.Current ? WorkStatuses.Pending : WorkStatuses.Current;
        if (job.WorkStatus != from) throw EqProblemException.Conflict("version_conflict", $"The job is {job.WorkStatus}, not {from}.", await DetailAsync(job.Id, ct));
        var now = clock.UtcNow;
        job.WorkStatus = to; job.UpdatedUtc = now;
        Event(job, actor, now, to == WorkStatuses.Current ? "started" : "returnedToPending", from, to);
        AuditLog.Add(db, actor, now, to == WorkStatuses.Current ? "job.start" : "job.return", "Job", job.Id.ToString(), job.EquipmentId, before: new { workStatus = from }, after: new { workStatus = to });
        await TouchAsync([job.EquipmentId], now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }

    // ================================================================ cancel (JOB12, J5, J6)
    /// <param name="anyJob">The caller holds eq.work.admin (Admin): may cancel any uncompleted job.</param>
    public async Task<CommandOutcome> CancelAsync(ActorContext actor, Guid id, JobVersionReason body, bool anyJob, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "The job is already cancelled.");
        if (job.WorkStatus == WorkStatuses.Completed) throw EqProblemException.Conflict("job_completed", "Completed work cannot be cancelled; an Admin corrects it instead.");
        if (!anyJob && job.CreatedByProfileId != actor.ProfileId) throw new EqProblemException(403, "not_job_creator", "EQ Team can cancel only the uncompleted jobs they created.");
        var reason = WorkText.Reason(body.Reason);
        if (job.ReopenCount > 0)
        {
            if (!anyJob) throw EqProblemException.Conflict("job_previously_completed", "This job was completed before; only an Admin can cancel it.");
            var committed = await CommittedLinesAsync(job.Id, ct);
            if (committed.Count > 0)
                throw new EqProblemException(409, "job_has_committed_replacements", "This job still holds committed replacement lines. Void them through a correction first.")
                { Extensions = new Dictionary<string, object?> { ["lines"] = committed.Select(l => l.Id).ToList() } };
        }
        var now = clock.UtcNow;
        job.IsCancelled = true; job.CancelledUtc = now; job.CancelledByProfileId = actor.ProfileId; job.CancellationReason = reason; job.UpdatedUtc = now;
        Event(job, actor, now, "cancelled", job.WorkStatus, job.WorkStatus, reason);
        AuditLog.Add(db, actor, now, "job.cancel", "Job", job.Id.ToString(), job.EquipmentId, reason: reason, before: new { isCancelled = false, job.WorkStatus }, after: new { isCancelled = true, job.WorkStatus });
        await TouchAsync([job.EquipmentId], now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }

    // ================================================================ reopen (JOB09, s5.3)
    public async Task<CommandOutcome> ReopenAsync(ActorContext actor, Guid id, JobVersionReason body, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "A cancelled job cannot be reopened.");
        if (job.WorkStatus != WorkStatuses.Completed) throw EqProblemException.Conflict("job_not_completed", "Only a completed job can be reopened.");
        await RequireActiveScopeAsync(job, ct);
        var reason = WorkText.Reason(body.Reason);
        var now = clock.UtcNow;
        var before = Fields(job);
        // Committed lines, events and installations stay exactly as they are: reopening never reverses a physical installation.
        // The previous completion fields stay on the job ("previously completed") until a re-completion replaces them.
        job.WorkStatus = WorkStatuses.Current; job.ReopenCount++; job.UpdatedUtc = now;
        job.ProgressPercent = null; job.ProgressUpdatedOn = null; job.ProgressNote = null;
        Event(job, actor, now, "reopened", WorkStatuses.Completed, WorkStatuses.Current, reason, job.CompletedOn, null, 100);
        AuditLog.Add(db, actor, now, "job.reopen", "Job", job.Id.ToString(), job.EquipmentId, reason: reason, before: before, after: Fields(job));
        await TouchAsync([job.EquipmentId], now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }

    // ================================================================ display switch (U1-C26, J7)
    public async Task<CommandOutcome> DisplayAsync(ActorContext actor, Guid id, JobDisplay body, CancellationToken ct)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        var show = body.ShowOnDashboard ?? throw EqProblemException.Validation("showOnDashboard", "Required.");
        var reason = Rules.CleanText(body.Reason, Rules.ReasonMax, out var re);
        if (re is not null) throw EqProblemException.Validation("reason", re);
        if (job.ShowOnDashboard == show) return new CommandOutcome(200, await DetailAsync(job.Id, ct));
        var now = clock.UtcNow;
        job.ShowOnDashboard = show; job.DisplayChangedUtc = now; job.DisplayChangedByProfileId = actor.ProfileId;
        Event(job, actor, now, show ? "displayShown" : "displayHidden", job.WorkStatus, job.WorkStatus, reason);
        AuditLog.Add(db, actor, now, "job.display", "Job", job.Id.ToString(), job.EquipmentId, reason: reason, before: new { showOnDashboard = !show }, after: new { showOnDashboard = show });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }

    // ================================================================ progress (U1-C50, J8)
    public async Task<CommandOutcome> ProgressAsync(ActorContext actor, Guid id, JobProgress body, CancellationToken ct, bool backdate = false)
    {
        var job = await LoadAsync(id, ct);
        await CheckVersionAsync(job, body.Version, ct);
        if (job.IsCancelled || job.WorkStatus == WorkStatuses.Completed)
            throw EqProblemException.Conflict("job_not_editable", job.IsCancelled ? "A cancelled job takes no progress." : "The job is already completed.");
        await RequireActiveScopeAsync(job, ct);
        var percent = body.Percent is { } pc and >= 0 and <= 100 ? pc : throw EqProblemException.Validation("percent", "An integer from 0 to 100.");
        var date = BusinessDate.Work(body.WorkDate, "workDate", Today);
        var errors = new FieldErrors();
        var note = WorkText.Required(body.Note, 2000, "note", errors, "A progress note is required.");
        errors.ThrowIfAny();
        if (job.ProgressUpdatedOn is { } last && date < last) throw EqProblemException.Validation("workDate", $"The work date cannot be before the latest progress ({BusinessDate.Text(last)}).");
        if (job.ReopenCount > 0 && job.CompletedOn is { } prior && date < prior) throw EqProblemException.Validation("workDate", $"The work date cannot be before the previous completion ({BusinessDate.Text(prior)}).");
        if (percent == 100) return await CompleteCoreAsync(actor, job, date, note, body.Lines ?? [], ct, backdate, body.Reason);
        if (body.Lines is { Count: > 0 }) throw EqProblemException.Validation("lines", "Replacement lines are recorded at 100% (completion).");
        var now = clock.UtcNow;
        var previous = job.ProgressPercent;
        var from = job.WorkStatus;
        if (percent > 0 && job.WorkStatus == WorkStatuses.Pending) job.WorkStatus = WorkStatuses.Current;
        job.ProgressPercent = percent; job.ProgressUpdatedOn = date; job.ProgressNote = note; job.UpdatedUtc = now;
        Event(job, actor, now, "progressUpdated", from, job.WorkStatus, note, date, percent, previous);
        AuditLog.Add(db, actor, now, "job.progress", "Job", job.Id.ToString(), job.EquipmentId, before: new { percent = previous, workStatus = from }, after: new { percent, workDate = BusinessDate.Text(date), workStatus = job.WorkStatus });
        await TouchAsync([job.EquipmentId], now, ct);
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, await DetailAsync(job.Id, ct));
    }
}
