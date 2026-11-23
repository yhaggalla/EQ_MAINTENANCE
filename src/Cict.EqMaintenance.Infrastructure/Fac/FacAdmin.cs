using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Fac;

/// <summary>
/// FAC Admin (API_CONTRACT s4.26; DATA_CONTRACT s17.1, s17.10, s17.12): cycle corrections with a reason (previous values kept),
/// Admin-entered due dates, the lists (disciplines, types, frequencies) and the settings. Every change is audited and bumps the FAC
/// data version.
/// </summary>
public sealed class FacAdmin(EqDbContext db, IClock clock, FacQuery query, FacWork work)
{
    public async Task LockCycleJobAsync(Guid cycleId, CancellationToken ct)
    {
        var jobId = await db.FacCycles.AsNoTracking().Where(c => c.Id == cycleId).Select(c => (Guid?)c.FacJobId).SingleOrDefaultAsync(ct);
        if (jobId is { } id) await FacData.LockJobAsync(db, id, ct);
    }

    private sealed record Item(string Entity, Guid Id, string Field, object? Before, object? After);

    // ================================================================ corrections (s17.10, FAC07)
    public async Task<CommandOutcome> CorrectAsync(ActorContext actor, Guid cycleId, FacCorrectBody body, CancellationToken ct)
    {
        var cycle = await db.FacCycles.SingleOrDefaultAsync(c => c.Id == cycleId, ct) ?? throw EqProblemException.NotFound("The cycle was not found.");
        var job = await db.FacJobs.SingleAsync(j => j.Id == cycle.FacJobId, ct);
        if (string.IsNullOrWhiteSpace(body.Version)) throw new EqProblemException(400, "version_required", "The cycle version is required.");
        FacData.CheckCycleVersion(db, cycle, body.Version, () => FacQuery.CycleView(cycle));
        var reason = WorkText.Reason(body.Reason);
        if (cycle.WorkState == FacWorkStates.Voided) throw EqProblemException.Conflict("version_conflict", "A voided cycle cannot be corrected.");
        var f = job.FrequencyId is { } fid ? await db.FacFrequencies.AsNoTracking().SingleAsync(x => x.Id == fid, ct) : null;
        var now = clock.UtcNow;
        var today = BusinessDate.Of(now);
        var items = new List<Item>();
        var correction = new FacCorrection { Id = Guid.CreateVersion7(), FacJobId = job.Id, FacCycleId = cycle.Id, Reason = reason, ActorProfileId = actor.ProfileId, OccurredUtc = now };
        db.FacCorrections.Add(correction); // first, so corrected updates can reference it; ItemsJson is filled at the end
        var wasCompleted = cycle.WorkState == FacWorkStates.Completed;
        var c = body.Cycle;
        if (c?.Reopen == true && c.Complete == true) throw EqProblemException.Validation("cycle", "Reopen and complete cannot be combined.");
        if (c?.NextDueOn is not null && c.Complete != true)
            throw EqProblemException.Validation("cycle.nextDueOn", "Enter a next due date when completing a running-hours cycle.");
        if ((body.Updates?.Length ?? 0) == 0 && c is null) throw EqProblemException.Validation("cycle", "Nothing to correct.");

        // 1. update items (quantity, work date, void); prior values kept in the correction items.
        var updates = await db.FacProgressUpdates.Where(u => u.FacCycleId == cycle.Id).ToListAsync(ct);
        var previousWorkDate = updates.Where(u => u.State == FacUpdateStates.Active).Max(u => (DateOnly?)u.WorkDate);
        if ((body.Updates ?? []).GroupBy(u => u.UpdateId).Any(g => g.Count() > 1))
            throw EqProblemException.Validation("updates", "Correct each update only once.");
        foreach (var uc in body.Updates ?? [])
        {
            var u = updates.SingleOrDefault(x => x.Id == uc.UpdateId) ?? throw EqProblemException.Validation("updates", "An update does not belong to this cycle.");
            if (u.State != FacUpdateStates.Active) throw EqProblemException.Validation("updates", "Only active updates can be corrected.");
            if (uc.Void == true)
            {
                items.Add(new Item("update", u.Id, "state", u.State, FacUpdateStates.VoidedByCorrection));
                u.State = FacUpdateStates.VoidedByCorrection; u.FacCorrectionId = correction.Id;
                continue;
            }
            if (uc.Quantity is { } q)
            {
                if (q < 1 || q > FacRules.MaxQuantity) throw new EqProblemException(422, "quantity_invalid", "A corrected quantity must be between 1 and 1,000,000.");
                items.Add(new Item("update", u.Id, "quantity", u.Quantity, q));
                u.Quantity = q; u.FacCorrectionId = correction.Id;
            }
            if (uc.WorkDate is not null)
            {
                var d = BusinessDate.Work(uc.WorkDate, "workDate", today);
                FacWork.CheckPeriodDate(cycle, d, "updates.workDate");
                items.Add(new Item("update", u.Id, "workDate", BusinessDate.Text(u.WorkDate), BusinessDate.Text(d)));
                u.WorkDate = d; u.FacCorrectionId = correction.Id;
            }
        }
        var active = updates.Where(u => u.State == FacUpdateStates.Active).ToList();
        var totalLong = active.Sum(u => (long)u.Quantity);
        if (totalLong > FacRules.MaxQuantity) throw EqProblemException.Unprocessable("quantity_exceeds_remaining", "The corrected quantity exceeds the cycle limit.");
        var total = (int)totalLong;
        var targetQuantity = cycle.TargetQuantity;
        // 2. target quantity
        if (c?.TargetQuantity is { } target)
        {
            if (target < 1 || target > FacRules.MaxQuantity) throw EqProblemException.Validation("cycle.targetQuantity", "Between 1 and 1,000,000.");
            items.Add(new Item("cycle", cycle.Id, "targetQuantity", cycle.TargetQuantity, target));
            targetQuantity = target;
        }
        if (total > targetQuantity)
            throw new EqProblemException(422, "quantity_exceeds_remaining", $"The corrected updates total {total}, above the cycle quantity {targetQuantity}.");
        if (total != cycle.CompletedQuantity) items.Add(new Item("cycle", cycle.Id, "completedQuantity", cycle.CompletedQuantity, total));

        // Validate the resulting dates before saving a cycle, audit row or successor.
        var latestWorkDate = active.Max(u => (DateOnly?)u.WorkDate);
        var willComplete = c?.Complete == true;
        var staysCompleted = wasCompleted && c?.Reopen != true;
        var suppliedDate = c?.CompletedOn is { } text ? BusinessDate.Work(text, "cycle.completedOn", today) : (DateOnly?)null;
        if (suppliedDate is not null && !staysCompleted && !willComplete)
            throw EqProblemException.Validation("cycle.completedOn", "Only a completed cycle has a completion date.");
        DateOnly? completedOn = null;
        DateOnly? nextDue = null;
        if (willComplete)
        {
            if (wasCompleted) throw EqProblemException.Validation("cycle.complete", "The cycle is already completed.");
            if (total != targetQuantity || latestWorkDate is not { } latestDate)
                throw EqProblemException.Validation("cycle.complete", "Only a cycle whose quantity equals its target can be completed.");
            if (FacWork.RequiresNextDue(job, f) && suppliedDate is not null && suppliedDate != latestDate)
                throw EqProblemException.Validation("cycle.completedOn", "Correct the work dates to change the effective completion date.");
            var effectiveDate = suppliedDate ?? latestDate;
            completedOn = effectiveDate;
            nextDue = FacWork.ValidateCompletion(job, f, cycle, effectiveDate, c!.NextDueOn, "cycle.nextDueOn");
        }
        else if (staysCompleted)
        {
            completedOn = suppliedDate ?? (previousWorkDate != latestWorkDate ? latestWorkDate : cycle.CompletedOn);
            if (completedOn is not { } effectiveDate)
                throw EqProblemException.Validation("cycle.completedOn", "A completed cycle requires a completion date.");
            FacWork.CheckPeriodDate(cycle, effectiveDate, "cycle.completedOn");
            if (completedOn != cycle.CompletedOn && FacWork.RequiresNextDue(job, f)
                && (await FollowingAsync(job, cycle, ct))?.DueOn is { } existingDue && existingDue <= effectiveDate)
                throw EqProblemException.Validation("cycle.completedOn", "The completion date must be before the following running-hours cycle's due date.");
        }
        if (cycle.Basis == FacCycleBases.Period)
            foreach (var update in active) FacWork.CheckPeriodDate(cycle, update.WorkDate, "updates.workDate");

        // 3. reopen / complete
        FacCycle? following = null;
        if (c?.Reopen == true)
        {
            if (!wasCompleted) throw EqProblemException.Validation("cycle.reopen", "Only a completed cycle can be reopened.");
            following = await FollowingAsync(job, cycle, ct);
            if (following is not null)
            {
                if (following.CompletedQuantity > 0 || await db.FacProgressUpdates.AnyAsync(u => u.FacCycleId == following.Id && u.State == FacUpdateStates.Active, ct))
                    throw EqProblemException.Conflict("later_progress_exists", "The following cycle already has progress; correct it first.");
                following.WorkState = FacWorkStates.Voided; following.VoidedUtc = now; following.VoidedReason = "adminCorrection";
                items.Add(new Item("cycle", following.Id, "workState", FacWorkStates.Pending, FacWorkStates.Voided));
                await db.SaveChangesAsync(ct);
            }
            items.Add(new Item("cycle", cycle.Id, "workState", FacWorkStates.Completed, total > 0 ? FacWorkStates.InProgress : FacWorkStates.Pending));
            items.Add(new Item("cycle", cycle.Id, "completedOn", BusinessDate.Text(cycle.CompletedOn), null));
            cycle.WorkState = total > 0 ? FacWorkStates.InProgress : FacWorkStates.Pending;
            cycle.CompletedOn = null; cycle.CompletedUtc = null; cycle.CompletedByProfileId = null;
            if (job.State == FacJobStates.Closed) { job.State = FacJobStates.Active; job.ClosedUtc = null; }
            if (cycle.Basis == FacCycleBases.Rolling && job.Kind == FacKinds.Recurring && job.State == FacJobStates.Active
                && await db.FacCycles.AnyAsync(x => x.FacJobId == job.Id && x.Id != cycle.Id && x.Basis == FacCycleBases.Rolling && (x.WorkState == FacWorkStates.Pending || x.WorkState == FacWorkStates.InProgress), ct))
                throw EqProblemException.Conflict("later_progress_exists", "Another cycle of this job is open.");
        }
        else if (wasCompleted && total != targetQuantity)
            throw EqProblemException.Validation("cycle", "A completed cycle must keep its full quantity; reopen it to record less.");
        else if (!wasCompleted)
            cycle.WorkState = total > 0 ? FacWorkStates.InProgress : FacWorkStates.Pending;

        cycle.TargetQuantity = targetQuantity;
        cycle.CompletedQuantity = total;

        if (willComplete)
        {
            items.Add(new Item("cycle", cycle.Id, "workState", cycle.WorkState, FacWorkStates.Completed));
            items.Add(new Item("cycle", cycle.Id, "completedOn", null, BusinessDate.Text(completedOn)));
            if (nextDue is not null) items.Add(new Item("cycle", cycle.Id, "nextDueOn", null, BusinessDate.Text(nextDue)));
            await db.SaveChangesAsync(ct);
            await work.CompleteCycleAsync(actor, job, f, cycle, completedOn!.Value, nextDue, now, ct);
        }

        // 4. correct dates of existing cycles
        else if (staysCompleted && completedOn != cycle.CompletedOn)
        {
            items.Add(new Item("cycle", cycle.Id, "completedOn", BusinessDate.Text(cycle.CompletedOn), BusinessDate.Text(completedOn)));
            cycle.CompletedOn = completedOn;
        }
        if (c?.DueOn is not null)
        {
            if (cycle.Basis == FacCycleBases.Period) throw EqProblemException.Validation("cycle.dueOn", "A daily or weekly period has no separate due date.");
            var d = BusinessDate.Optional(c.DueOn, "cycle.dueOn")!.Value;
            items.Add(new Item("cycle", cycle.Id, "dueOn", BusinessDate.Text(cycle.DueOn), BusinessDate.Text(d)));
            cycle.DueOn = d; cycle.DueBasis = FacDueBases.AdminEntered;
        }
        if (items.Count == 0) throw EqProblemException.Validation("cycle", "Nothing changes.");
        // Correction forms use the cycle version, including edits that only change a progress row.
        db.Entry(cycle).Property(x => x.CompletedQuantity).IsModified = true;
        await db.SaveChangesAsync(ct);

        // 5. LastDoneOn follows the latest completed cycle; the following open cycle's due date is recomputed from it (s17.10).
        var lastDone = await work.PreviousCompletionAsync(job, ct);
        if (lastDone != job.LastDoneOn) items.Add(new Item("job", job.Id, "lastDoneOn", BusinessDate.Text(job.LastDoneOn), BusinessDate.Text(lastDone)));
        job.LastDoneOn = lastDone;
        var latestCompleted = await db.FacCycles.Where(x => x.FacJobId == job.Id && x.WorkState == FacWorkStates.Completed).OrderByDescending(x => x.Sequence).FirstOrDefaultAsync(ct);
        if (latestCompleted?.Id == cycle.Id && cycle.Basis == FacCycleBases.Rolling)
        {
            var next = await FollowingAsync(job, cycle, ct);
            if (next is { DueBasis: FacDueBases.LastDonePlusInterval } && FacRules.HasInterval(next.IntervalMonths, next.IntervalDays) && cycle.CompletedOn is { } done)
            {
                var due = FacRules.AddInterval(done, next.IntervalMonths, next.IntervalDays);
                if (due != next.DueOn) { items.Add(new Item("cycle", next.Id, "dueOn", BusinessDate.Text(next.DueOn), BusinessDate.Text(due))); next.DueOn = due; }
            }
        }
        job.UpdatedUtc = now; job.StatusChangedUtc = now;
        var view = items.Select(i => new { entity = i.Entity, id = i.Id, field = i.Field, before = i.Before, after = i.After }).ToList();
        correction.ItemsJson = Json.Serialize(view);
        await db.SaveChangesAsync(ct);
        FacData.Audit(db, actor, now, "fac.correction", job.Id, reason, null, new { correctionId = correction.Id, cycleId, items = items.Count });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, new { correctionId = correction.Id, reason, items = view, job = await query.SummaryAsync(job.Id, ct) });
    }

    private Task<FacCycle?> FollowingAsync(FacJob job, FacCycle cycle, CancellationToken ct) =>
        db.FacCycles.Where(x => x.FacJobId == job.Id && x.Sequence > cycle.Sequence && x.Basis == FacCycleBases.Rolling && x.WorkState != FacWorkStates.Voided)
            .OrderBy(x => x.Sequence).FirstOrDefaultAsync(ct);

    /// <summary>Admin-entered due date of the current cycle (SOW V2 s5.2; FAC04).</summary>
    public async Task<CommandOutcome> DueDateAsync(ActorContext actor, Guid jobId, FacDueDateBody body, CancellationToken ct)
    {
        var job = await db.FacJobs.SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        Versions.Check(db, job, body.Version, j => j.RowVersion, () => query.SummaryAsync(jobId, ct).GetAwaiter().GetResult());
        var reason = WorkText.Reason(body.Reason);
        if (job.State != FacJobStates.Active) throw EqProblemException.Conflict("job_not_active", "Only an active job has a current cycle.");
        var due = BusinessDate.Optional(body.DueOn, "dueOn") ?? throw EqProblemException.Validation("dueOn", "The due date is required.");
        var open = await db.FacCycles.SingleOrDefaultAsync(c => c.FacJobId == jobId && c.Basis == FacCycleBases.Rolling && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress), ct)
            ?? throw EqProblemException.Validation("dueOn", "Daily and weekly jobs are due within their own period.");
        var now = clock.UtcNow;
        var before = new { dueOn = BusinessDate.Text(open.DueOn), open.DueBasis };
        open.DueOn = due; open.DueBasis = FacDueBases.AdminEntered;
        job.UpdatedUtc = now; job.StatusChangedUtc = now;
        FacData.Audit(db, actor, now, "fac.job.dueDate", jobId, reason, before, new { dueOn = BusinessDate.Text(due), dueBasis = FacDueBases.AdminEntered, cycleId = open.Id });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await query.SummaryAsync(jobId, ct));
    }

    // ================================================================ lists (S24: Admin-maintained frequency list)
    public async Task<object> ListsAsync(CancellationToken ct) => new
    {
        disciplines = (await db.FacDisciplines.AsNoTracking().OrderBy(d => d.SortOrder).ThenBy(d => d.Name).ToListAsync(ct))
            .Select(d => new { id = d.Id, code = d.Code, name = d.Name, sortOrder = d.SortOrder, isActive = d.IsActive, version = Versions.Token(d.RowVersion) }),
        types = (await db.FacJobTypes.AsNoTracking().OrderBy(d => d.SortOrder).ThenBy(d => d.Name).ToListAsync(ct))
            .Select(t => new { id = t.Id, code = t.Code, name = t.Name, icon = t.Icon, sortOrder = t.SortOrder, isActive = t.IsActive, version = Versions.Token(t.RowVersion) }),
        frequencies = (await db.FacFrequencies.AsNoTracking().OrderBy(d => d.SortOrder).ThenBy(d => d.Label).ToListAsync(ct))
            .Select(f => new { id = f.Id, code = f.Code, label = f.Label, kind = f.Kind, intervalMonths = f.IntervalMonths, intervalDays = f.IntervalDays, cycleBasis = f.CycleBasis, sortOrder = f.SortOrder, isActive = f.IsActive, version = Versions.Token(f.RowVersion) }),
    };

    private static string Code(string? code)
    {
        if (!Domain.Common.Rules.IsLowerCode(code, 32)) throw EqProblemException.Validation("code", "Lowercase letters, digits and '-', at most 32 characters.");
        return code!;
    }

    public async Task<CommandOutcome> CreateListItemAsync(ActorContext actor, string list, FacListItemBody body, CancellationToken ct)
    {
        await FacData.AppLockAsync(db, "fac-lists", ct);
        var code = Code(body.Code);
        var now = clock.UtcNow;
        var name = FacData.Required(body.Name, 100, "name", "The name is required.");
        var sort = body.SortOrder ?? 100;
        Guid id = Guid.CreateVersion7();
        switch (list)
        {
            case "disciplines":
                if (await db.FacDisciplines.AnyAsync(x => x.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", "This code is already in use.");
                db.FacDisciplines.Add(new FacDiscipline { Id = id, Code = code, Name = name, SortOrder = sort });
                break;
            case "types":
                if (await db.FacJobTypes.AnyAsync(x => x.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", "This code is already in use.");
                db.FacJobTypes.Add(new FacJobType { Id = id, Code = code, Name = name, Icon = Icon(body.Icon), SortOrder = sort });
                break;
            default:
                if (await db.FacFrequencies.AnyAsync(x => x.Code == code, ct)) throw EqProblemException.Conflict("duplicate_code", "This code is already in use.");
                db.FacFrequencies.Add(Frequency(id, code, name, body.Kind, body.IntervalMonths, body.IntervalDays, body.CycleBasis, sort));
                break;
        }
        AuditLog.Add(db, actor, now, "fac.list.create", "FacList", id.ToString(), null, null, null, new { list, code, name, body.Kind, body.IntervalMonths, body.IntervalDays, body.CycleBasis, sort });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(201, await ListsAsync(ct));
    }

    private static string Icon(string? icon) => icon is null or "inspection" or "service" or "generic" ? icon ?? "generic" : throw EqProblemException.Validation("icon", "inspection, service or generic.");

    public static FacFrequency Frequency(Guid id, string code, string label, string? kind, int? months, int? days, string? basis, int sort)
    {
        var k = kind ?? FacFrequencyKinds.Interval;
        if (!FacFrequencyKinds.All.Contains(k)) throw EqProblemException.Validation("kind", "interval, runningHours or asRequired.");
        var b = basis ?? FacCycleBases.Rolling;
        if (!FacCycleBases.All.Contains(b)) throw EqProblemException.Validation("cycleBasis", "rolling or period.");
        if (k == FacFrequencyKinds.Interval)
        {
            if ((months is > 0) == (days is > 0)) throw EqProblemException.Validation("intervalMonths", "Give exactly one of interval months or interval days.");
            if (months is > 600 || days is > 3660) throw EqProblemException.Validation("intervalMonths", "The interval is too long.");
            if (b == FacCycleBases.Period && days is not (1 or 7)) throw EqProblemException.Validation("cycleBasis", "Only Daily (1 day) and Weekly (7 days) use period cycles.");
        }
        else
        {
            if (months is not null || days is not null) throw EqProblemException.Validation("intervalMonths", "Running hours and As required have no interval.");
            if (b != FacCycleBases.Rolling) throw EqProblemException.Validation("cycleBasis", "Only interval frequencies use period cycles.");
        }
        return new FacFrequency { Id = id, Code = code, Label = label, Kind = k, IntervalMonths = months is > 0 ? months : null, IntervalDays = days is > 0 ? days : null, CycleBasis = b, SortOrder = sort };
    }

    public async Task<CommandOutcome> EditListItemAsync(ActorContext actor, string list, Guid id, FacListEditBody body, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var name = FacData.Required(body.Name, 100, "name", "The name is required.");
        object before, after;
        switch (list)
        {
            case "disciplines":
            {
                var x = await db.FacDisciplines.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                before = new { x.Name, x.SortOrder };
                x.Name = name; x.SortOrder = body.SortOrder ?? x.SortOrder;
                after = new { x.Name, x.SortOrder };
                break;
            }
            case "types":
            {
                var x = await db.FacJobTypes.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                before = new { x.Name, x.SortOrder, x.Icon };
                x.Name = name; x.SortOrder = body.SortOrder ?? x.SortOrder; x.Icon = Icon(body.Icon ?? x.Icon);
                after = new { x.Name, x.SortOrder, x.Icon };
                break;
            }
            default:
            {
                var x = await db.FacFrequencies.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                before = new { x.Label, x.SortOrder, x.IntervalMonths, x.IntervalDays };
                // Codes, kinds and cycle basis are immutable; an interval change affects cycles opened afterwards only (s17.1).
                var check = Frequency(x.Id, x.Code, name, x.Kind, x.Kind == FacFrequencyKinds.Interval ? body.IntervalMonths ?? (body.IntervalDays is null ? x.IntervalMonths : null) : null,
                    x.Kind == FacFrequencyKinds.Interval ? body.IntervalDays ?? (body.IntervalMonths is null ? x.IntervalDays : null) : null, x.CycleBasis, body.SortOrder ?? x.SortOrder);
                x.Label = check.Label; x.SortOrder = check.SortOrder; x.IntervalMonths = check.IntervalMonths; x.IntervalDays = check.IntervalDays;
                after = new { x.Label, x.SortOrder, x.IntervalMonths, x.IntervalDays };
                break;
            }
        }
        AuditLog.Add(db, actor, now, "fac.list.edit", "FacList", id.ToString(), null, null, before, after);
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await ListsAsync(ct));
    }

    public async Task<CommandOutcome> SetListItemActiveAsync(ActorContext actor, string list, Guid id, FacVersionReason body, bool active, CancellationToken ct)
    {
        var now = clock.UtcNow;
        switch (list)
        {
            case "disciplines":
            {
                var x = await db.FacDisciplines.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                x.IsActive = active;
                break;
            }
            case "types":
            {
                var x = await db.FacJobTypes.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                x.IsActive = active;
                break;
            }
            default:
            {
                var x = await db.FacFrequencies.SingleOrDefaultAsync(d => d.Id == id, ct) ?? throw EqProblemException.NotFound();
                Versions.Check(db, x, body.Version, r => r.RowVersion, () => new { });
                x.IsActive = active;
                break;
            }
        }
        AuditLog.Add(db, actor, now, active ? "fac.list.activate" : "fac.list.deactivate", "FacList", id.ToString(), null, FacData.Clean(body.Reason, Domain.Common.Rules.ReasonMax, "reason"), new { isActive = !active }, new { isActive = active });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await ListsAsync(ct));
    }

    // ================================================================ settings (s17.12)
    public async Task<object> SettingsAsync(CancellationToken ct)
    {
        var s = await db.FacSettings.AsNoTracking().SingleOrDefaultAsync(x => x.Id == 1, ct);
        var v = s ?? new FacSettings();
        return new { version = s is null ? null : Versions.Token(s.RowVersion), dueSoonDays = v.DueSoonDays, dashboardRefreshSeconds = v.DashboardRefreshSeconds, dashboardScrollPixelsPerSecond = v.DashboardScrollPixelsPerSecond, reducedMotionPageSeconds = 8 };
    }

    public async Task<CommandOutcome> EditSettingsAsync(ActorContext actor, FacSettingsBody body, CancellationToken ct)
    {
        await FacData.AppLockAsync(db, "fac-settings", ct);
        var s = await db.FacSettings.SingleOrDefaultAsync(x => x.Id == 1, ct);
        if (s is null)
        {
            if (!string.IsNullOrEmpty(body.Version)) throw EqProblemException.Conflict("version_conflict", "The settings changed before your update was saved.", await SettingsAsync(ct));
            s = new FacSettings();
            db.FacSettings.Add(s);
        }
        else Versions.Check(db, s, body.Version, r => r.RowVersion, () => SettingsAsync(ct).GetAwaiter().GetResult());
        var errors = new FieldErrors();
        if (body.DueSoonDays is not (>= 1 and <= 60)) errors.Add("dueSoonDays", "Between 1 and 60.");
        if (body.DashboardRefreshSeconds is not (>= 30 and <= 600)) errors.Add("dashboardRefreshSeconds", "Between 30 and 600.");
        if (body.DashboardScrollPixelsPerSecond is not (>= 5 and <= 80)) errors.Add("dashboardScrollPixelsPerSecond", "Between 5 and 80.");
        errors.ThrowIfAny();
        var before = new { s.DueSoonDays, s.DashboardRefreshSeconds, s.DashboardScrollPixelsPerSecond };
        s.DueSoonDays = body.DueSoonDays!.Value; s.DashboardRefreshSeconds = body.DashboardRefreshSeconds!.Value; s.DashboardScrollPixelsPerSecond = body.DashboardScrollPixelsPerSecond!.Value;
        AuditLog.Add(db, actor, clock.UtcNow, "fac.settings.edit", "FacSettings", "1", null, null, before, new { s.DueSoonDays, s.DashboardRefreshSeconds, s.DashboardScrollPixelsPerSecond });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, await SettingsAsync(ct));
    }
}
