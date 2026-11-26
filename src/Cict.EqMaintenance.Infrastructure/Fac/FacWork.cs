using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Fac;

/// <summary>
/// FAC commands (DATA_CONTRACT s17.2-s17.8, API_CONTRACT s4.23): master list, progress, Done today / this week, hold, same-day undo,
/// display switch and job picture. Every command runs in one transaction through CommandRunner, holding the job lock (UPDLOCK,
/// HOLDLOCK) before the idempotency re-check; progress carries the cycle version. Completion never changes anything in the EQ section.
/// </summary>
public sealed class FacWork(EqDbContext db, IClock clock, FacQuery query, FacPhotos photos)
{
    public Task LockAsync(Guid jobId, CancellationToken ct) => FacData.LockJobAsync(db, jobId, ct);

    public async Task LockForUpdateAsync(Guid updateId, CancellationToken ct)
    {
        var jobId = await db.FacProgressUpdates.AsNoTracking().Where(u => u.Id == updateId).Select(u => (Guid?)u.FacJobId).SingleOrDefaultAsync(ct);
        if (jobId is { } id) await FacData.LockJobAsync(db, id, ct);
    }

    public async Task LockForPhotoAsync(Guid photoId, CancellationToken ct)
    {
        var jobId = await db.FacPhotos.AsNoTracking().Where(p => p.Id == photoId).Select(p => (Guid?)p.FacJobId).SingleOrDefaultAsync(ct);
        if (jobId is { } id) await FacData.LockJobAsync(db, id, ct);
    }

    // ================================================================ lists and fields
    private async Task<(FacDiscipline D, FacJobType T, FacFrequency? F)> ResolveAsync(string? disciplineCode, string? typeCode, string? frequencyCode, bool frequencyRequired, FacJob? existing, CancellationToken ct)
    {
        var errors = new FieldErrors();
        var d = await db.FacDisciplines.AsNoTracking().SingleOrDefaultAsync(x => x.Code == disciplineCode, ct);
        if (d is null || (!d.IsActive && d.Id != existing?.DisciplineId)) errors.Add("disciplineCode", "Choose an active discipline.");
        var t = await db.FacJobTypes.AsNoTracking().SingleOrDefaultAsync(x => x.Code == typeCode, ct);
        if (t is null || (!t.IsActive && t.Id != existing?.TypeId)) errors.Add("typeCode", "Choose an active type.");
        FacFrequency? f = null;
        if (frequencyCode is not null)
        {
            f = await db.FacFrequencies.AsNoTracking().SingleOrDefaultAsync(x => x.Code == frequencyCode, ct);
            if (f is null || (!f.IsActive && f.Id != existing?.FrequencyId)) errors.Add("frequencyCode", "Choose an active frequency.");
        }
        else if (frequencyRequired) errors.Add("frequencyCode", "Choose a frequency.");
        errors.ThrowIfAny();
        return (d!, t!, f);
    }

    private sealed record Fields(string Name, int Quantity, string Kind, Guid? PicProfileId, string? PicName, string? Mode, DateOnly? LastDoneOn, string? Remarks);

    private async Task<Fields> FieldsAsync(string? name, int? quantity, string? kind, Guid? picProfileId, string? picName, string? mode, string? lastDoneOn, string? remarks, FacFrequency? f, CancellationToken ct)
    {
        var errors = new FieldErrors();
        var n = WorkText.Required(name, FacRules.MaxNameLength, "name", errors, "The job name is required.");
        var q = quantity ?? 1;
        if (q < 1 || q > FacRules.MaxQuantity) errors.Add("quantity", "Between 1 and 1,000,000.");
        var k = kind ?? FacKinds.Recurring;
        if (!FacKinds.All.Contains(k)) errors.Add("kind", "recurring, oneTime or continuous.");
        if (mode is not null && !FacModes.All.Contains(mode)) errors.Add("mode", "inHouse, outsource or null.");
        var pn = WorkText.Clean(picName, 200, "picName", errors);
        if (picProfileId is not null && pn is not null) errors.Add("picName", "Choose a FAC Team user or type a name, not both.");
        if (picProfileId is { } pid && !await db.UserProfiles.AnyAsync(p => p.ProfileId == pid && p.IsActive && db.UserProfileRoles.Any(r => r.ProfileId == pid && r.RoleCode == EqRoles.FacTeam), ct))
            errors.Add("picProfileId", "Choose an active FAC Team user.");
        var r = WorkText.Clean(remarks, FacRules.MaxRemarksLength, "remarks", errors);
        errors.ThrowIfAny();
        var today = FacData.Today(clock);
        DateOnly? last = null;
        if (lastDoneOn is not null) last = BusinessDate.Work(lastDoneOn, "lastDoneOn", today);
        if (f is { CycleBasis: FacCycleBases.Period } && k != FacKinds.Recurring)
            throw EqProblemException.Unprocessable("kind_frequency_mismatch", "Daily and weekly frequencies are only for recurring jobs.");
        return new Fields(n, q, k, picProfileId, pn, mode, last, r);
    }

    private static object MasterView(FacJob j) => new
    {
        j.Name, j.DisciplineId, j.TypeId, j.FrequencyId, j.Quantity, j.Kind, j.PicProfileId, j.PicName, j.Mode, lastDoneOn = BusinessDate.Text(j.OpeningLastDoneOn), j.Remarks,
    };

    /// <summary>Next update ordinal of a job (callers hold the job lock).</summary>
    public static async Task<int> NextOrdinalAsync(EqDbContext db, Guid jobId, CancellationToken ct) =>
        (await db.FacProgressUpdates.Where(u => u.FacJobId == jobId).MaxAsync(u => (int?)u.Ordinal, ct) ?? 0)
        + db.FacProgressUpdates.Local.Count(u => u.FacJobId == jobId && db.Entry(u).State == EntityState.Added) + 1;

    private async Task<int> NextSequenceAsync(Guid jobId, CancellationToken ct) =>
        (await db.FacCycles.Where(c => c.FacJobId == jobId).MaxAsync(c => (int?)c.Sequence, ct) ?? 0) + 1;

    /// <summary>Opens a rolling cycle (C1) with the due rule of s17.3/s17.4; period jobs get no row until the first update (C2).</summary>
    public static FacCycle? NewRollingCycle(FacJob job, FacFrequency? f, int sequence, string reason, DateTime now, DateOnly? dueFrom, string dueBasisIfDue = FacDueBases.LastDonePlusInterval)
    {
        if (FacQuery.IsPeriod(f, job.Kind)) return null;
        var due = RollingDue(job.Kind, f, dueFrom);
        var basis = due.HasValue ? dueBasisIfDue : FacDueBases.None;
        return new FacCycle
        {
            Id = Guid.CreateVersion7(), FacJobId = job.Id, Sequence = sequence, Basis = FacCycleBases.Rolling, DueOn = due, DueBasis = basis,
            IntervalMonths = f?.IntervalMonths, IntervalDays = f?.IntervalDays, TargetQuantity = job.Quantity, CompletedQuantity = 0,
            WorkState = FacWorkStates.Pending, OpenedReason = reason, OpenedUtc = now,
        };
    }

    private static DateOnly? RollingDue(string kind, FacFrequency? frequency, DateOnly? lastDone) =>
        kind == FacKinds.Recurring && frequency is { Kind: FacFrequencyKinds.Interval } && lastDone is { } from
            ? FacRules.AddInterval(from, frequency.IntervalMonths, frequency.IntervalDays) : null;

    private async Task<bool> HasProgressAsync(FacCycle cycle, CancellationToken ct) => cycle.CompletedQuantity > 0
        || await db.FacProgressUpdates.AnyAsync(update => update.FacCycleId == cycle.Id && update.State == FacUpdateStates.Active, ct);

    public async Task<(DateOnly? Current, DateOnly? Proposed)> InspectRollingEditAsync(FacJob job, EditFacJob edit, FacFrequency? frequency, CancellationToken ct)
    {
        var open = await db.FacCycles.AsNoTracking().SingleOrDefaultAsync(cycle => cycle.FacJobId == job.Id && cycle.Basis == FacCycleBases.Rolling
            && (cycle.WorkState == FacWorkStates.Pending || cycle.WorkState == FacWorkStates.InProgress), ct);
        if (open?.DueOn is null || open.DueBasis == FacDueBases.AdminEntered || await HasProgressAsync(open, ct)) return (open?.DueOn, null);
        var anyCompleted = await db.FacCycles.AnyAsync(cycle => cycle.FacJobId == job.Id && cycle.WorkState == FacWorkStates.Completed, ct);
        var lastDone = anyCompleted ? job.LastDoneOn : BusinessDate.Optional(edit.LastDoneOn, "lastDoneOn");
        return (open.DueOn, RollingDue(edit.Kind ?? FacKinds.Recurring, frequency, lastDone));
    }

    // ================================================================ create (S23, ACC04)
    public async Task<CommandOutcome> CreateAsync(ActorContext actor, CreateFacJob body, FacCaller caller, CancellationToken ct)
    {
        if ((body.Kind ?? FacKinds.Recurring) == FacKinds.OneTime) caller.RequireAny(EqFeatures.FacOneTimeJobsAdd, EqFeatures.FacMasterListManage);
        else caller.RequireAny(EqFeatures.FacMasterListManage);
        var (d, t, f) = await ResolveAsync(body.DisciplineCode, body.TypeCode, body.FrequencyCode, true, null, ct);
        var x = await FieldsAsync(body.Name, body.Quantity, body.Kind, body.PicProfileId, body.PicName, body.Mode, body.LastDoneOn, body.Remarks, f, ct);
        var now = clock.UtcNow;
        var job = new FacJob
        {
            Id = Guid.CreateVersion7(), Number = await FacData.NextNumberAsync(db, ct), DisciplineId = d.Id, TypeId = t.Id, Name = x.Name, FrequencyId = f!.Id,
            Quantity = x.Quantity, Kind = x.Kind, PicProfileId = x.PicProfileId, PicName = x.PicName, Mode = x.Mode, OpeningLastDoneOn = x.LastDoneOn, LastDoneOn = x.LastDoneOn,
            Remarks = x.Remarks, State = FacJobStates.Active, DataOrigin = FacOrigins.User, CreatedByProfileId = actor.ProfileId, CreatedUtc = now, UpdatedUtc = now, StatusChangedUtc = now,
        };
        db.FacJobs.Add(job);
        var cycle = NewRollingCycle(job, f, 1, FacOpenedReasons.JobCreated, now, x.LastDoneOn);
        if (cycle is not null) db.FacCycles.Add(cycle);
        FacData.Audit(db, actor, now, "fac.job.create", job.Id, after: new { job.Number, master = MasterView(job), dueOn = BusinessDate.Text(cycle?.DueOn) });
        await db.SaveChangesAsync(ct);
        if (body.JobPictureUploadId is { } upload)
        {
            var photo = (await photos.ConsumeAsync(actor, job.Id, FacPhotoPurposes.JobPicture, null, [upload], ct)).Single();
            await db.SaveChangesAsync(ct);
            job.JobPictureId = photo.Id;
            await db.SaveChangesAsync(ct);
        }
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(201, await query.SummaryAsync(job.Id, ct));
    }

    // ================================================================ edit (F2-F6)
    public async Task<CommandOutcome> EditAsync(ActorContext actor, Guid id, EditFacJob body, FacCaller caller, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        var hasProgress = await db.FacProgressUpdates.AnyAsync(u => u.FacJobId == id && u.Kind != FacUpdateKinds.ImportOpening, ct);
        if (!caller.Has(EqFeatures.FacMasterListManage))
        {
            caller.RequireAny(EqFeatures.FacMasterListManage, EqFeatures.FacOneTimeJobsAdd);
            if (job.Kind != FacKinds.OneTime || job.CreatedByProfileId != actor.ProfileId)
                throw new EqProblemException(403, "forbidden_role", "Only the creator of a one-time job (before any progress) or a master-list manager can edit this job.");
            if (hasProgress) throw EqProblemException.Conflict("job_has_progress", "This one-time job already has progress; ask a master-list manager or the Admin.");
            if ((body.Kind ?? FacKinds.OneTime) != FacKinds.OneTime) throw new EqProblemException(403, "forbidden_role", "Only a master-list manager can change the job kind.");
        }
        var (d, t, f) = await ResolveAsync(body.DisciplineCode, body.TypeCode, body.FrequencyCode, job.DataOrigin != FacOrigins.FacImport || job.FrequencyId is not null, job, ct);
        var x = await FieldsAsync(body.Name, body.Quantity, body.Kind, body.PicProfileId, body.PicName, body.Mode, body.LastDoneOn, body.Remarks, f, ct);
        var now = clock.UtcNow;
        var before = MasterView(job);
        var oldF = job.FrequencyId is { } ofid ? await db.FacFrequencies.AsNoTracking().SingleAsync(z => z.Id == ofid, ct) : null;
        var cycles = await db.FacCycles.Where(c => c.FacJobId == id && c.WorkState != FacWorkStates.Voided).ToListAsync(ct);
        var open = cycles.FirstOrDefault(c => c.Basis == FacCycleBases.Rolling && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress));
        var anyCompleted = cycles.Any(c => c.WorkState == FacWorkStates.Completed);
        var openHasProgress = open is not null && await HasProgressAsync(open, ct);

        if (x.Kind != job.Kind && hasProgress) throw EqProblemException.Conflict("job_has_progress", "The job kind can change only before any progress (F6).");
        if (x.LastDoneOn != job.OpeningLastDoneOn && anyCompleted)
            throw EqProblemException.Conflict("job_has_progress", "The last done date changes only through completion, undo or an Admin correction once a cycle is completed (F5).");
        // F3: the open cycle follows the quantity, never below what is already done.
        if (x.Quantity != job.Quantity)
        {
            var today = FacData.Today(clock);
            var periodOpen = cycles.Where(c => c.Basis == FacCycleBases.Period && c.WorkState != FacWorkStates.Completed && c.PeriodEnd >= today).ToList();
            foreach (var c in new[] { open }.Where(c => c is not null).Concat(periodOpen))
            {
                if (x.Quantity < c!.CompletedQuantity) throw EqProblemException.Conflict("quantity_below_progress", $"Quantity cannot be below the {c.CompletedQuantity} already done in the current cycle.");
                c.TargetQuantity = x.Quantity;
            }
        }
        var basisChanged = FacQuery.IsPeriod(oldF, job.Kind) != FacQuery.IsPeriod(f, x.Kind);
        if (basisChanged && (openHasProgress || cycles.Any(c => c.Basis == FacCycleBases.Period && c.WorkState != FacWorkStates.Completed && c.CompletedQuantity > 0)))
            throw EqProblemException.Conflict("job_has_progress", "Switching between daily/weekly and other frequencies needs a cycle without progress.");

        job.DisciplineId = d.Id; job.TypeId = t.Id; job.Name = x.Name; job.FrequencyId = f?.Id; job.Quantity = x.Quantity; job.Kind = x.Kind;
        job.PicProfileId = x.PicProfileId; job.PicName = x.PicName; job.Mode = x.Mode; job.Remarks = x.Remarks;
        if (!anyCompleted) { job.OpeningLastDoneOn = x.LastDoneOn; job.LastDoneOn = x.LastDoneOn; }
        job.UpdatedUtc = now;

        if (basisChanged && open is not null)
        {
            open.WorkState = FacWorkStates.Voided; open.VoidedUtc = now; open.VoidedReason = "frequencyChange";
            await db.SaveChangesAsync(ct);
            open = null;
        }
        if (job.State == FacJobStates.Active && open is null && !FacQuery.IsPeriod(f, job.Kind))
        {
            var c = NewRollingCycle(job, f, await NextSequenceAsync(id, ct), FacOpenedReasons.JobCreated, now, job.LastDoneOn);
            if (c is not null) { db.FacCycles.Add(c); open = c; }
        }
        else if (open is not null && !openHasProgress && open.DueBasis != FacDueBases.AdminEntered)
        {
            // F4/F5: a cycle without progress takes the new interval and last done date.
            var fresh = NewRollingCycle(job, f, open.Sequence, open.OpenedReason, now, job.LastDoneOn)!;
            open.DueOn = fresh.DueOn; open.DueBasis = fresh.DueBasis; open.IntervalMonths = fresh.IntervalMonths; open.IntervalDays = fresh.IntervalDays;
        }
        FacData.Audit(db, actor, now, "fac.job.edit", id, before: before, after: MasterView(job));
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }

    // ================================================================ deactivate / reactivate (S23: never deleted)
    public async Task<CommandOutcome> SetActiveAsync(ActorContext actor, Guid id, FacVersionReason body, bool activate, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        var now = clock.UtcNow;
        var before = job.State;
        string? reason;
        if (!activate)
        {
            if (job.State == FacJobStates.Deactivated) throw EqProblemException.Conflict("job_not_active", "The job is already deactivated.");
            reason = WorkText.Reason(body.Reason);
            job.State = FacJobStates.Deactivated; job.DeactivatedUtc = now; job.DeactivatedByProfileId = actor.ProfileId; job.DeactivatedReason = reason;
        }
        else
        {
            if (job.State != FacJobStates.Deactivated) throw EqProblemException.Conflict("job_not_active", "Only a deactivated job can be reactivated.");
            reason = FacData.Clean(body.Reason, Domain.Common.Rules.ReasonMax, "reason");
            var f = job.FrequencyId is { } fid ? await db.FacFrequencies.AsNoTracking().SingleAsync(z => z.Id == fid, ct) : null;
            var open = await db.FacCycles.AnyAsync(c => c.FacJobId == id && c.Basis == FacCycleBases.Rolling && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress), ct);
            var completed = await db.FacCycles.AnyAsync(c => c.FacJobId == id && c.WorkState == FacWorkStates.Completed, ct);
            if (open || FacQuery.IsPeriod(f, job.Kind)) job.State = FacJobStates.Active;
            else if (job.Kind != FacKinds.Recurring && completed) job.State = FacJobStates.Closed;
            else
            {
                job.State = FacJobStates.Active;
                var c = NewRollingCycle(job, f, await NextSequenceAsync(id, ct), FacOpenedReasons.Reactivated, now, job.LastDoneOn);
                if (c is not null) db.FacCycles.Add(c);
            }
            job.DeactivatedUtc = null; job.DeactivatedByProfileId = null; job.DeactivatedReason = null;
        }
        job.UpdatedUtc = now; job.StatusChangedUtc = now;
        FacData.Audit(db, actor, now, activate ? "fac.job.reactivate" : "fac.job.deactivate", id, reason, new { state = before }, new { state = job.State });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }

    // ================================================================ progress (S25, FAC05-FAC07, FAC09)
    private sealed record Target(FacCycle Cycle, bool Created);

    private async Task<(FacJob Job, FacFrequency? F)> ActiveJobAsync(Guid id, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        if (job.State != FacJobStates.Active) throw EqProblemException.Conflict("job_not_active", "This job is not active (closed or deactivated).");
        if (job.IsOnHold) throw EqProblemException.Conflict("job_on_hold", "This job is on hold. Release it before recording progress.");
        var f = job.FrequencyId is { } fid ? await db.FacFrequencies.AsNoTracking().SingleAsync(x => x.Id == fid, ct) : null;
        return (job, f);
    }

    /// <summary>The cycle an update targets (s17.5 rule 2): the open rolling cycle, or the period cycle of the work date (created lazily).</summary>
    private async Task<Target> TargetAsync(FacJob job, FacFrequency? f, Guid? cycleId, string? cycleVersion, DateOnly? seenPeriodStart, DateOnly workDate, DateOnly today, DateTime now, CancellationToken ct)
    {
        object Current() => query.SummaryAsync(job.Id, ct).GetAwaiter().GetResult();
        if (!FacQuery.IsPeriod(f, job.Kind))
        {
            var open = await db.FacCycles.SingleOrDefaultAsync(c => c.FacJobId == job.Id && c.Basis == FacCycleBases.Rolling && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress), ct)
                ?? throw EqProblemException.Conflict("cycle_already_completed", "This job has no open cycle.", Current());
            if (cycleId is { } cid && cid != open.Id) throw EqProblemException.Conflict("version_conflict", "The cycle changed before your update was saved. Reload and review.", Current());
            FacData.CheckCycleVersion(db, open, cycleVersion, Current);
            if (job.LastDoneOn is { } last && workDate < last)
                throw new EqProblemException(422, "date_before_previous_completion", "The work date cannot be before the previous completion date.") { Errors = new Dictionary<string, string[]> { ["workDate"] = [$"On or after {BusinessDate.Text(last)}."] } };
            return new Target(open, false);
        }
        var days = f!.IntervalDays!.Value;
        var start = FacRules.PeriodStart(workDate, days);
        var currentStart = FacRules.PeriodStart(today, days);
        if (start != currentStart && start != currentStart.AddDays(-days))
            throw new EqProblemException(422, "date_outside_cycle", "Only the current or the previous period can be updated.") { Errors = new Dictionary<string, string[]> { ["workDate"] = ["Outside the current or previous period."] } };
        if (seenPeriodStart is { } seen && seen != start)
            throw new EqProblemException(422, "date_outside_cycle", "The work date is outside the period you were updating.") { Errors = new Dictionary<string, string[]> { ["periodStart"] = ["Reload: the period changed."] } };
        var row = await db.FacCycles.SingleOrDefaultAsync(c => c.FacJobId == job.Id && c.Basis == FacCycleBases.Period && c.PeriodStart == start && c.WorkState != FacWorkStates.Voided, ct);
        if (row is not null)
        {
            if (row.WorkState == FacWorkStates.Completed) throw EqProblemException.Conflict("cycle_already_completed", "This period is already completed.", Current());
            FacData.CheckCycleVersion(db, row, cycleVersion, Current);
            return new Target(row, false);
        }
        if (!string.IsNullOrEmpty(cycleVersion)) throw EqProblemException.Conflict("version_conflict", "The cycle changed before your update was saved. Reload and review.", Current());
        var created = new FacCycle
        {
            Id = Guid.CreateVersion7(), FacJobId = job.Id, Sequence = await NextSequenceAsync(job.Id, ct), Basis = FacCycleBases.Period, PeriodStart = start,
            PeriodEnd = FacRules.PeriodEnd(start, days), DueOn = FacRules.PeriodEnd(start, days), DueBasis = FacDueBases.Period, IntervalDays = days,
            TargetQuantity = job.Quantity, CompletedQuantity = 0, WorkState = FacWorkStates.Pending, OpenedReason = FacOpenedReasons.PeriodFirstUpdate, OpenedUtc = now,
        };
        db.FacCycles.Add(created);
        return new Target(created, true);
    }

    public async Task<CommandOutcome> ProgressAsync(ActorContext actor, Guid id, FacProgressBody body, CancellationToken ct)
    {
        var (job, f) = await ActiveJobAsync(id, ct);
        var now = clock.UtcNow;
        var today = BusinessDate.Of(now);
        var workDate = BusinessDate.Work(body.WorkDate, "workDate", today);
        var seen = BusinessDate.Optional(body.PeriodStart, "periodStart");
        var target = await TargetAsync(job, f, body.CycleId, body.CycleVersion, seen, workDate, today, now, ct);
        return await RecordAsync(actor, job, f, target, body.AllDone, body.Quantity, workDate, body.Note, body.PhotoUploadIds ?? [], body.ConfirmCompletion, body.NextDueOn, FacUpdateKinds.Progress, now, ct);
    }

    /// <summary>Done today (Daily) / Done this week (Weekly): the current period's remainder, today, implied confirmation (FAC05).</summary>
    public async Task<CommandOutcome> DoneAsync(ActorContext actor, Guid id, FacDoneBody body, string kind, CancellationToken ct)
    {
        var (job, f) = await ActiveJobAsync(id, ct);
        var days = kind == FacUpdateKinds.DoneToday ? 1 : 7;
        if (!FacQuery.IsPeriod(f, job.Kind) || f!.IntervalDays != days)
            throw EqProblemException.Validation("job", kind == FacUpdateKinds.DoneToday ? "Done today is only for daily jobs." : "Done this week is only for weekly jobs.");
        var now = clock.UtcNow;
        var today = BusinessDate.Of(now);
        var seen = BusinessDate.Optional(body.PeriodStart, "periodStart") ?? throw EqProblemException.Validation("periodStart", "The period start is required.");
        if (seen != FacRules.PeriodStart(today, days))
            throw EqProblemException.Conflict("version_conflict", "The period changed (a new day or week started). Reload and review.", await query.SummaryAsync(id, ct));
        var target = await TargetAsync(job, f, null, body.CycleVersion, seen, today, today, now, ct);
        return await RecordAsync(actor, job, f, target, true, null, today, body.Note, body.PhotoUploadIds ?? [], true, null, kind, now, ct);
    }

    private async Task<CommandOutcome> RecordAsync(ActorContext actor, FacJob job, FacFrequency? f, Target target, bool allDone, int? quantity, DateOnly workDate, string? noteText,
        IReadOnlyList<Guid> photoIds, bool confirm, string? nextDueText, string kind, DateTime now, CancellationToken ct)
    {
        var cycle = target.Cycle;
        var remainder = cycle.TargetQuantity - cycle.CompletedQuantity;
        int qty;
        if (allDone) qty = remainder;
        else
        {
            if (quantity is not { } q || q < 1)
                throw new EqProblemException(422, "quantity_invalid", "Enter a quantity of at least 1, or All done.") { Errors = new Dictionary<string, string[]> { ["quantity"] = ["At least 1."] } };
            if (q > remainder)
                throw new EqProblemException(422, "quantity_exceeds_remaining", $"Only {remainder} of {cycle.TargetQuantity} remain in this cycle.") { Errors = new Dictionary<string, string[]> { ["quantity"] = [$"At most {remainder}."] } };
            qty = q;
        }
        var note = FacData.Clean(noteText, FacRules.MaxNoteLength, "note");
        if (photoIds.Count > FacRules.MaxPhotosPerUpdate) throw EqProblemException.Unprocessable("too_many_photos", "At most five photos can be added to one update.");
        var completes = cycle.CompletedQuantity + qty == cycle.TargetQuantity;
        if (completes && !confirm)
            throw EqProblemException.Conflict("completion_confirmation_required", "This update completes the cycle. Confirm to complete it.", await query.SummaryAsync(job.Id, ct));
        DateOnly? completedOn = null;
        DateOnly? nextDue = null;
        if (completes)
        {
            var latest = await db.FacProgressUpdates.Where(u => u.FacCycleId == cycle.Id && u.State == FacUpdateStates.Active)
                .MaxAsync(u => (DateOnly?)u.WorkDate, ct);
            completedOn = latest > workDate ? latest : workDate;
            nextDue = ValidateCompletion(job, f, cycle, completedOn.Value, nextDueText, "nextDueOn");
        }
        else if (nextDueText is not null)
            throw EqProblemException.Validation("nextDueOn", "Only a completing update of a running-hours job takes a next due date.");

        var update = new FacProgressUpdate
        {
            Id = Guid.CreateVersion7(), FacJobId = job.Id, FacCycleId = cycle.Id, Ordinal = await NextOrdinalAsync(db, job.Id, ct), Kind = kind, Quantity = qty, WorkDate = workDate, Note = note, CompletesCycle = completes,
            State = FacUpdateStates.Active, ActorProfileId = actor.ProfileId, RecordedUtc = now, IdempotencyKey = actor.IdempotencyKey, PhotoCount = photoIds.Count,
        };
        db.FacProgressUpdates.Add(update);
        if (target.Created) await db.SaveChangesAsync(ct);
        await photos.ConsumeAsync(actor, job.Id, FacPhotoPurposes.Completion, update.Id, photoIds, ct);
        var beforeQty = cycle.CompletedQuantity;
        cycle.CompletedQuantity += qty;
        cycle.WorkState = FacWorkStates.InProgress;
        job.UpdatedUtc = now;
        if (beforeQty == 0) job.StatusChangedUtc = now;
        await db.SaveChangesAsync(ct);
        if (completedOn is { } done) await CompleteCycleAsync(actor, job, f, cycle, done, nextDue, now, ct);
        FacData.Audit(db, actor, now, "fac." + kind, job.Id, null, new { cycleId = cycle.Id, completedQuantity = beforeQty },
            new { updateId = update.Id, cycleId = cycle.Id, quantity = qty, workDate = BusinessDate.Text(workDate), completedQuantity = cycle.CompletedQuantity, completes, photos = photoIds.Count, nextDueOn = BusinessDate.Text(nextDue) });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(201, new
        {
            update = new { id = update.Id, kind, quantity = qty, workDate = BusinessDate.Text(workDate), note, completesCycle = completes, recordedUtc = now, photoIds },
            job = await query.SummaryAsync(job.Id, ct),
        });
    }

    internal static void CheckPeriodDate(FacCycle cycle, DateOnly date, string field)
    {
        if (cycle.Basis == FacCycleBases.Period
            && (cycle.PeriodStart is not { } start || cycle.PeriodEnd is not { } end || date < start || date > end))
            throw new EqProblemException(422, "date_outside_cycle", "This date must stay within the recorded cycle period.")
            { Errors = new Dictionary<string, string[]> { [field] = ["Outside the recorded cycle period."] } };
    }

    internal static bool RequiresNextDue(FacJob job, FacFrequency? frequency) =>
        job.Kind == FacKinds.Recurring && frequency?.Kind == FacFrequencyKinds.RunningHours;

    internal static DateOnly? ValidateCompletion(FacJob job, FacFrequency? frequency, FacCycle cycle, DateOnly completedOn, string? nextDueText, string field)
    {
        CheckPeriodDate(cycle, completedOn, "cycle.completedOn");
        if (!RequiresNextDue(job, frequency))
        {
            if (nextDueText is not null)
                throw EqProblemException.Validation(field, "Only a completing update of a running-hours job takes a next due date.");
            return null;
        }

        var nextDue = BusinessDate.Optional(nextDueText, field);
        if (nextDue is null || nextDue <= completedOn)
            throw new EqProblemException(422, "next_due_required", "Enter the next due date after the effective completion date for a running-hours job.")
            { Errors = new Dictionary<string, string[]> { [field] = [$"Required, after {BusinessDate.Text(completedOn)}."] } };
        return nextDue;
    }

    /// <summary>C3: persist a validated completion and open the next cycle, or close a one-time/continuous job.</summary>
    internal async Task CompleteCycleAsync(ActorContext actor, FacJob job, FacFrequency? f, FacCycle cycle, DateOnly completedOn, DateOnly? nextDue, DateTime now, CancellationToken ct)
    {
        cycle.WorkState = FacWorkStates.Completed;
        cycle.CompletedOn = completedOn;
        cycle.CompletedUtc = now;
        cycle.CompletedByProfileId = actor.ProfileId;
        if (job.LastDoneOn is null || completedOn > job.LastDoneOn) job.LastDoneOn = completedOn;
        job.StatusChangedUtc = now;
        await db.SaveChangesAsync(ct); // the open-cycle unique index needs the completion saved before the next cycle exists
        if (job.Kind != FacKinds.Recurring)
        {
            job.State = FacJobStates.Closed;
            job.ClosedUtc = now;
            return;
        }
        if (cycle.Basis == FacCycleBases.Period) return;
        var next = NewRollingCycle(job, f, await NextSequenceAsync(job.Id, ct), FacOpenedReasons.PreviousCompleted, now, completedOn)!;
        if (nextDue is { } nd) { next.DueOn = nd; next.DueBasis = FacDueBases.EnteredAtCompletion; }
        db.FacCycles.Add(next);
    }

    // ================================================================ same-day undo (s17.6, FAC07)
    public async Task<CommandOutcome> UndoAsync(ActorContext actor, Guid updateId, FacUndoBody body, CancellationToken ct, DateTime? requestedUtc = null)
    {
        var u = await db.FacProgressUpdates.SingleOrDefaultAsync(x => x.Id == updateId, ct) ?? throw EqProblemException.NotFound("The update was not found.");
        if (u.Kind == FacUpdateKinds.ImportOpening || u.ActorProfileId != actor.ProfileId)
            throw new EqProblemException(403, "not_update_author", "Only the author can undo an update (imported opening values need an Admin correction).");
        if (u.State != FacUpdateStates.Active) throw EqProblemException.Conflict("not_latest_update", "This update is no longer active.");
        var now = clock.UtcNow;
        if (BusinessDate.Of(u.RecordedUtc) != BusinessDate.Of(requestedUtc ?? now)) throw EqProblemException.Conflict("undo_window_passed", "An update can be undone only on the day it was recorded (Asia/Colombo). Ask the Admin for a correction.");
        var latest = await db.FacProgressUpdates.Where(x => x.FacJobId == u.FacJobId && x.State == FacUpdateStates.Active).OrderByDescending(x => x.Ordinal).FirstAsync(ct);
        if (latest.Id != u.Id) throw EqProblemException.Conflict("not_latest_update", "Only your latest update on this job can be undone.");
        var reason = FacData.Clean(body.Reason, Domain.Common.Rules.ReasonMax, "reason");
        var job = await db.FacJobs.SingleAsync(j => j.Id == u.FacJobId, ct);
        var cycle = await db.FacCycles.SingleAsync(c => c.Id == u.FacCycleId, ct);
        var wasCompleted = cycle.WorkState == FacWorkStates.Completed;
        if (wasCompleted && cycle.Basis == FacCycleBases.Rolling && job.Kind == FacKinds.Recurring)
        {
            var next = await db.FacCycles.SingleOrDefaultAsync(c => c.FacJobId == job.Id && c.Sequence > cycle.Sequence && c.Basis == FacCycleBases.Rolling && c.WorkState != FacWorkStates.Voided, ct);
            if (next is not null)
            {
                if (next.CompletedQuantity > 0 || await db.FacProgressUpdates.AnyAsync(x => x.FacCycleId == next.Id && x.State == FacUpdateStates.Active, ct))
                    throw EqProblemException.Conflict("later_progress_exists", "The next cycle already has progress, so this completion cannot be undone.");
                next.WorkState = FacWorkStates.Voided; next.VoidedUtc = now; next.VoidedReason = "undo";
                await db.SaveChangesAsync(ct); // before the reverted cycle becomes the open one again (unique index)
            }
        }
        u.State = FacUpdateStates.Undone;
        u.UndoneUtc = now;
        cycle.CompletedQuantity -= u.Quantity;
        if (wasCompleted)
        {
            cycle.CompletedOn = null; cycle.CompletedUtc = null; cycle.CompletedByProfileId = null;
            if (job.State == FacJobStates.Closed) { job.State = FacJobStates.Active; job.ClosedUtc = null; }
        }
        var otherActive = await db.FacProgressUpdates.AnyAsync(x => x.FacCycleId == cycle.Id && x.State == FacUpdateStates.Active && x.Id != u.Id, ct);
        cycle.WorkState = cycle.CompletedQuantity > 0 || otherActive ? FacWorkStates.InProgress : FacWorkStates.Pending;
        foreach (var p in await db.FacPhotos.Where(p => p.FacProgressUpdateId == u.Id && p.State == FacPhotoStates.Active).ToListAsync(ct))
        {
            p.State = FacPhotoStates.Removed; p.RemovedByProfileId = actor.ProfileId; p.RemovedUtc = now; p.RemovedReason = "undo";
        }
        await db.SaveChangesAsync(ct);
        job.LastDoneOn = await PreviousCompletionAsync(job, ct);
        job.UpdatedUtc = now; job.StatusChangedUtc = now;
        FacData.Audit(db, actor, now, "fac.undo", job.Id, reason, new { updateId, quantity = u.Quantity, cycleCompleted = wasCompleted },
            new { updateId, state = FacUpdateStates.Undone, completedQuantity = cycle.CompletedQuantity, lastDoneOn = BusinessDate.Text(job.LastDoneOn) });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, new { updateId, state = u.State, job = await query.SummaryAsync(job.Id, ct) });
    }

    /// <summary>LastDoneOn = the latest completed cycle's CompletedOn, else the opening value (next due derives from recorded dates).</summary>
    public async Task<DateOnly?> PreviousCompletionAsync(FacJob job, CancellationToken ct) =>
        await db.FacCycles.Where(c => c.FacJobId == job.Id && c.WorkState == FacWorkStates.Completed).OrderByDescending(c => c.CompletedOn).ThenByDescending(c => c.Sequence).Select(c => c.CompletedOn).FirstOrDefaultAsync(ct)
        ?? job.OpeningLastDoneOn;

    // ================================================================ hold / release (s17.7, FAC08)
    public async Task<CommandOutcome> HoldAsync(ActorContext actor, Guid id, FacVersionReason body, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        if (job.State != FacJobStates.Active) throw EqProblemException.Conflict("job_not_active", "Only an active job can be put on hold.");
        if (job.IsOnHold) throw EqProblemException.Conflict("job_on_hold", "This job is already on hold.");
        var reason = WorkText.Reason(body.Reason);
        var now = clock.UtcNow;
        job.IsOnHold = true; job.HoldReason = reason; job.HeldSinceUtc = now; job.HeldByProfileId = actor.ProfileId; job.UpdatedUtc = now; job.StatusChangedUtc = now;
        db.FacHoldEvents.Add(new FacHoldEvent { Id = Guid.CreateVersion7(), FacJobId = id, Kind = "hold", Reason = reason, ActorProfileId = actor.ProfileId, OccurredUtc = now });
        FacData.Audit(db, actor, now, "fac.hold", id, reason, new { onHold = false }, new { onHold = true });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }

    public async Task<CommandOutcome> ReleaseAsync(ActorContext actor, Guid id, FacVersionOnly body, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        if (!job.IsOnHold) throw EqProblemException.Validation("version", "The job is not on hold.");
        var now = clock.UtcNow;
        var reason = job.HoldReason;
        job.IsOnHold = false; job.HoldReason = null; job.HeldSinceUtc = null; job.HeldByProfileId = null; job.UpdatedUtc = now; job.StatusChangedUtc = now;
        db.FacHoldEvents.Add(new FacHoldEvent { Id = Guid.CreateVersion7(), FacJobId = id, Kind = "release", ActorProfileId = actor.ProfileId, OccurredUtc = now });
        FacData.Audit(db, actor, now, "fac.release", id, null, new { onHold = true, holdReason = reason }, new { onHold = false });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }

    // ================================================================ display switch (F7) and job picture (S26)
    public async Task<CommandOutcome> DisplayAsync(ActorContext actor, Guid id, FacDisplayBody body, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        var reason = FacData.Clean(body.Reason, Domain.Common.Rules.ReasonMax, "reason");
        if (job.ShowOnDashboard == body.ShowOnDashboard) return new CommandOutcome(200, await query.SummaryAsync(id, ct));
        var now = clock.UtcNow;
        var before = job.ShowOnDashboard;
        job.ShowOnDashboard = body.ShowOnDashboard; job.DisplayChangedUtc = now; job.DisplayChangedByProfileId = actor.ProfileId; job.UpdatedUtc = now;
        FacData.Audit(db, actor, now, "fac.job.display", id, reason, new { showOnDashboard = before }, new { showOnDashboard = body.ShowOnDashboard });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }

    public async Task<CommandOutcome> JobPictureAsync(ActorContext actor, Guid id, FacJobPictureBody body, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == id, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(id, ct).GetAwaiter().GetResult());
        var upload = body.PhotoUploadId ?? throw EqProblemException.Validation("photoUploadId", "Choose a photo.");
        var now = clock.UtcNow;
        Guid? old = null;
        if (job.JobPictureId is { } previous)
        {
            var p = await db.FacPhotos.SingleAsync(x => x.Id == previous, ct);
            if (p.State == FacPhotoStates.Active) { p.State = FacPhotoStates.Replaced; old = p.Id; }
        }
        var photo = (await photos.ConsumeAsync(actor, id, FacPhotoPurposes.JobPicture, null, [upload], ct)).Single();
        await db.SaveChangesAsync(ct);
        job.JobPictureId = photo.Id; job.UpdatedUtc = now;
        FacData.Audit(db, actor, now, "fac.job.picture", id, null, new { photoId = old }, new { photoId = photo.Id });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(id, ct));
    }
}
