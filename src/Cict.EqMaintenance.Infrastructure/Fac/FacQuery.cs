using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Fac;

/// <summary>FAC Jobs list filters (API_CONTRACT s4.22). Every value is validated by the endpoint.</summary>
public sealed record FacJobFilter(
    string View = "all", IReadOnlyList<string>? Status = null, IReadOnlyList<string>? Flag = null, string? Discipline = null, string? Type = null,
    string? Mode = null, string? Pic = null, string? Frequency = null, string? Kind = null, string State = "active", string Display = "all", string? Q = null, string Sort = "lane", DueFilter? Due = null);

/// <summary>One computed job row: the summary plus the values used for sorting and filtering.</summary>
public sealed record FacRow(FacJob Job, object Summary, string Status, FacDue Due, int Group, string Discipline, string Type, string? FrequencyCode,
    string? PicToken, string PicDisplay, DateOnly? DueOn, int CompletedQuantity, int TargetQuantity, FacCycle? Current, bool Period);

/// <summary>
/// FAC read model (DATA_CONTRACT s17.4, s17.11, s18.5; API_CONTRACT s4.22): computed status, flags, due countdown and quantities for
/// every job from its recorded cycles; nothing calculated is ever typed or stored. Dates are Asia/Colombo business dates.
/// </summary>
public sealed class FacQuery(EqDbContext db, IClock clock)
{
    public static readonly IReadOnlyList<string> Statuses = ["pending", "inProgress", "onHold", "completed"];
    public static readonly IReadOnlyList<string> FlagValues = ["overdue", "dueSoon"];

    private sealed record Lists(Dictionary<Guid, FacDiscipline> Disciplines, Dictionary<Guid, FacJobType> Types, Dictionary<Guid, FacFrequency> Frequencies, FacSettings Settings, DateOnly Today);

    private async Task<Lists> ListsAsync(CancellationToken ct) => new(
        await db.FacDisciplines.AsNoTracking().ToDictionaryAsync(d => d.Id, ct),
        await db.FacJobTypes.AsNoTracking().ToDictionaryAsync(t => t.Id, ct),
        await db.FacFrequencies.AsNoTracking().ToDictionaryAsync(f => f.Id, ct),
        await FacData.SettingsAsync(db, ct),
        FacData.Today(clock));

    public static bool IsPeriod(FacFrequency? f, string kind) => f is { CycleBasis: FacCycleBases.Period } && kind == FacKinds.Recurring;

    /// <summary>Rows for the given jobs (one round trip per related table).</summary>
    public async Task<List<FacRow>> RowsAsync(IReadOnlyList<FacJob> jobs, CancellationToken ct)
    {
        if (jobs.Count == 0) return [];
        var l = await ListsAsync(ct);
        var ids = jobs.Select(j => j.Id).ToList();
        var dailyStart = l.Today;
        var weeklyStart = FacRules.PeriodStart(l.Today, 7);
        var cycles = await db.FacCycles.AsNoTracking()
            .Where(c => ids.Contains(c.FacJobId) && (
                (c.Basis == FacCycleBases.Rolling && (c.WorkState == FacWorkStates.Pending || c.WorkState == FacWorkStates.InProgress)) ||
                (c.Basis == FacCycleBases.Period && c.WorkState != FacWorkStates.Voided && (c.PeriodStart == dailyStart || c.PeriodStart == weeklyStart))))
            .ToListAsync(ct);
        var lastCompletedSeq = await db.FacCycles.AsNoTracking().Where(c => ids.Contains(c.FacJobId) && c.WorkState == FacWorkStates.Completed)
            .GroupBy(c => c.FacJobId).Select(g => new { JobId = g.Key, Seq = g.Max(c => c.Sequence) }).ToListAsync(ct);
        var lastKeys = lastCompletedSeq.Select(x => x.JobId.ToString() + "/" + x.Seq).ToHashSet();
        var lastJobIds = lastCompletedSeq.Select(x => x.JobId).ToList();
        var lastCompleted = (await db.FacCycles.AsNoTracking().Where(c => lastJobIds.Contains(c.FacJobId) && c.WorkState == FacWorkStates.Completed).ToListAsync(ct))
            .Where(c => lastKeys.Contains(c.FacJobId.ToString() + "/" + c.Sequence)).ToDictionary(c => c.FacJobId);
        var pictureIds = jobs.Where(j => j.JobPictureId != null).Select(j => j.JobPictureId!.Value).ToList();
        var pictures = await db.FacPhotos.AsNoTracking().Where(p => pictureIds.Contains(p.Id) && p.State == FacPhotoStates.Active).Select(p => p.Id).ToListAsync(ct);
        var picIds = jobs.Where(j => j.PicProfileId != null).Select(j => j.PicProfileId!.Value).Distinct().ToList();
        var picNames = await db.UserProfiles.AsNoTracking().Where(p => picIds.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        var progressJobIds = (await db.FacProgressUpdates.AsNoTracking().Where(u => ids.Contains(u.FacJobId) && u.Kind != FacUpdateKinds.ImportOpening)
            .Select(u => u.FacJobId).Distinct().ToListAsync(ct)).ToHashSet();
        return jobs.Select(j => Build(j, l, cycles, lastCompleted, pictures, picNames, progressJobIds)).ToList();
    }

    private static FacRow Build(FacJob j, Lists l, List<FacCycle> cycles, Dictionary<Guid, FacCycle> lastCompleted, List<Guid> pictures, Dictionary<Guid, string> picNames, HashSet<Guid> progressJobs)
    {
        var f = j.FrequencyId is { } fid ? l.Frequencies.GetValueOrDefault(fid) : null;
        var period = IsPeriod(f, j.Kind);
        var d = l.Disciplines[j.DisciplineId];
        var t = l.Types[j.TypeId];
        lastCompleted.TryGetValue(j.Id, out var last);
        FacCycle? current;
        DateOnly? periodStart = null, periodEnd = null;
        if (period)
        {
            var days = f!.IntervalDays!.Value;
            periodStart = FacRules.PeriodStart(l.Today, days);
            periodEnd = FacRules.PeriodEnd(periodStart.Value, days);
            current = cycles.FirstOrDefault(c => c.FacJobId == j.Id && c.Basis == FacCycleBases.Period && c.PeriodStart == periodStart);
        }
        else current = cycles.FirstOrDefault(c => c.FacJobId == j.Id && c.Basis == FacCycleBases.Rolling);

        var closed = j.State == FacJobStates.Closed;
        // Closed jobs show the cycle that completed them; an active rolling job shows its open cycle.
        var shown = closed ? last : current;
        DateOnly? dueOn = period ? periodEnd : current?.DueOn;
        var currentCompleted = period && current?.WorkState == FacWorkStates.Completed;
        var due = j.State == FacJobStates.Active ? FacRules.Due(dueOn, currentCompleted, period, l.Today, l.Settings.DueSoonDays) : default;
        var completedQty = shown?.CompletedQuantity ?? 0;
        var target = shown?.TargetQuantity ?? j.Quantity;
        var status = FacRules.Status(j.State, j.IsOnHold, currentCompleted, completedQty, period, last is not null, due);
        if (status == "completed" && !period && !closed && last is not null && completedQty == 0)
        {
            // s17.11: "Completed, next due <date>": quantities of the cycle just completed.
            completedQty = last.CompletedQuantity;
            target = last.TargetQuantity;
        }
        var flags = new List<string>();
        if (due.Overdue) flags.Add("overdue");
        if (due.DueSoon) flags.Add("dueSoon");
        var group = due.Overdue ? 0 : status == "onHold" ? 1 : status == "inProgress" ? 2 : due.DueSoon ? 3 : status == "pending" ? 4 : 5;
        string? picToken = j.PicProfileId?.ToString() ?? (j.PicName is { } pn ? "name-" + FacData.NameSlug(pn) : null);
        var picDisplay = j.PicProfileId is { } pid ? picNames.GetValueOrDefault(pid, "Unknown profile") : j.PicName ?? "";
        var dueBasis = period ? FacDueBases.Period : current?.DueBasis ?? FacDueBases.None;
        var summary = new
        {
            id = j.Id,
            number = j.Number,
            version = Convert.ToBase64String(j.RowVersion),
            discipline = new { code = d.Code, name = d.Name },
            type = new { code = t.Code, name = t.Name, icon = t.Icon },
            name = j.Name,
            frequency = f is null ? null : new { code = f.Code, label = f.Label },
            quantity = j.Quantity,
            kind = j.Kind,
            pic = j.PicProfileId is null && j.PicName is null ? null : new { profileId = j.PicProfileId, name = picDisplay },
            mode = j.Mode,
            state = j.State,
            status,
            flags,
            holdReason = j.IsOnHold ? j.HoldReason : null,
            currentCycle = new
            {
                id = current?.Id,
                version = current is null ? null : Convert.ToBase64String(current.RowVersion),
                basis = period ? FacCycleBases.Period : FacCycleBases.Rolling,
                periodStart = BusinessDate.Text(periodStart),
                periodEnd = BusinessDate.Text(periodEnd),
                dueOn = BusinessDate.Text(j.State == FacJobStates.Active ? dueOn : null),
                dueBasis,
                noDueReason = j.State == FacJobStates.Active && dueOn is null ? NoDueReason(j, f) : null,
                daysOverdue = due.DaysOverdue,
                dueInDays = due.DueInDays,
                completedQuantity = completedQty,
                targetQuantity = target,
                progressQuantity = current?.CompletedQuantity ?? 0,
                progressTargetQuantity = current?.TargetQuantity ?? j.Quantity,
                percent = FacRules.Percent(completedQty, target),
                sequence = current?.Sequence,
                awaitingConfirmation = current is not null && current.WorkState != FacWorkStates.Completed && current.CompletedQuantity == current.TargetQuantity,
            },
            lastDoneOn = BusinessDate.Text(j.LastDoneOn),
            openingLastDoneOn = BusinessDate.Text(j.OpeningLastDoneOn),
            canEditLastDoneOn = last is null,
            jobPicture = j.JobPictureId is { } pic && pictures.Contains(pic) ? new { photoId = pic, thumbUrl = FacData.ThumbUrl(pic), fullUrl = FacData.FullUrl(pic) } : null,
            remarks = j.Remarks,
            origin = j.DataOrigin,
            sourceRow = j.SourceRow,
            sourceSplitIndex = j.SourceSplitIndex,
            updatedUtc = j.UpdatedUtc,
            statusChangedUtc = j.StatusChangedUtc,
            showOnDashboard = j.ShowOnDashboard,
            doneAction = period ? (f!.IntervalDays == 1 ? "doneToday" : "doneThisWeek") : null,
            nextDueRequired = f?.Kind == FacFrequencyKinds.RunningHours && j.Kind == FacKinds.Recurring,
            createdByProfileId = j.CreatedByProfileId,
            hasProgress = progressJobs.Contains(j.Id),
        };
        return new FacRow(j, summary, status, due, group, d.Code, t.Code, f?.Code, picToken, picDisplay, dueOn, completedQty, target, current, period);
    }

    public static string NoDueReason(FacJob j, FacFrequency? f)
    {
        if (j.Kind == FacKinds.Continuous) return "Continuous job: tracked by quantity, no due date unless an Admin enters one.";
        if (j.Kind == FacKinds.OneTime) return "One-time job: no due date unless an Admin enters one.";
        if (f is null) return "Frequency not set: no due date until the Admin sets the frequency or a date.";
        if (f.Kind == FacFrequencyKinds.AsRequired) return "As required: no due date.";
        if (f.Kind == FacFrequencyKinds.RunningHours) return "Running hours: the next due date is entered at completion.";
        return "No due date until first completion or an Admin-entered date.";
    }

    public async Task<FacRow> RowAsync(Guid jobId, CancellationToken ct)
    {
        var job = await db.FacJobs.AsNoTracking().SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        return (await RowsAsync([job], ct)).Single();
    }

    public async Task<object> SummaryAsync(Guid jobId, CancellationToken ct) => (await RowAsync(jobId, ct)).Summary;

    /// <summary>Filtered rows in display order (the list, My work and the export use the same rows, FAC12).</summary>
    public async Task<(List<FacRow> Rows, Dictionary<string, int> Totals)> FilteredAsync(FacJobFilter f, Guid caller, CancellationToken ct)
    {
        var q = db.FacJobs.AsNoTracking().AsQueryable();
        var state = f.View == "mywork" ? FacJobStates.Active : f.State;
        if (state != "all") q = q.Where(j => j.State == state);
        if (f.Display == "shown") q = q.Where(j => j.ShowOnDashboard);
        else if (f.Display == "hidden") q = q.Where(j => !j.ShowOnDashboard);
        if (f.Kind is { } kind) q = q.Where(j => j.Kind == kind);
        if (f.Mode is { } mode) q = mode == "none" ? q.Where(j => j.Mode == null) : q.Where(j => j.Mode == mode);
        if (f.Discipline is { } dc) q = q.Where(j => db.FacDisciplines.Any(d => d.Id == j.DisciplineId && d.Code == dc));
        if (f.Type is { } tc) q = q.Where(j => db.FacJobTypes.Any(t => t.Id == j.TypeId && t.Code == tc));
        if (f.Frequency is { } fc) q = fc == "none" ? q.Where(j => j.FrequencyId == null) : q.Where(j => db.FacFrequencies.Any(x => x.Id == j.FrequencyId && x.Code == fc));
        if (!string.IsNullOrWhiteSpace(f.Q))
        {
            var term = f.Q.Trim();
            q = q.Where(j => j.Name.Contains(term) || j.Number.Contains(term) || (j.Remarks != null && j.Remarks.Contains(term)) || (j.PicName != null && j.PicName.Contains(term)));
        }
        var jobs = await q.Take(20_000).ToListAsync(ct);
        var rows = await RowsAsync(jobs, ct);
        if (f.Pic is { } pic) rows = rows.Where(r => r.PicToken == pic || (pic == "none" && r.PicToken is null)).ToList();
        if (f.View == "mywork") rows = rows.Where(r => r.Due.Overdue || r.Due.DueSoon || r.Status == "inProgress").ToList();
        // Repair-U2ag (D-572): the Due filter works on the due date the card shows (an active job's current cycle), so the list, its counts and the export agree.
        if (f.Due is { } due)
        {
            var today = FacData.Today(clock);
            rows = rows.Where(r => due.Matches(r.Job.State == FacJobStates.Active ? r.DueOn : null, r.Due.Overdue, today)).ToList();
        }
        var totals = Statuses.ToDictionary(s => s, s => rows.Count(r => r.Status == s));
        totals["overdue"] = rows.Count(r => r.Due.Overdue);
        totals["dueSoon"] = rows.Count(r => r.Due.DueSoon);
        if (f.Status is { Count: > 0 } st) rows = rows.Where(r => st.Contains(r.Status)).ToList();
        if (f.Flag is { Count: > 0 } fl) rows = rows.Where(r => (fl.Contains("overdue") && r.Due.Overdue) || (fl.Contains("dueSoon") && r.Due.DueSoon)).ToList();
        IEnumerable<FacRow> ordered = f.Sort switch
        {
            "name" => rows.OrderBy(r => r.Job.Name, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Job.Number, StringComparer.Ordinal),
            "number" => rows.OrderBy(r => r.Job.Number, StringComparer.Ordinal),
            "due" => rows.OrderBy(r => r.DueOn is null).ThenBy(r => r.DueOn).ThenBy(r => r.Job.Name, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Job.Number, StringComparer.Ordinal),
            _ => LaneOrder(rows),
        };
        if (f.View == "mywork") ordered = ordered.OrderBy(r => r.Job.PicProfileId == caller ? 0 : 1); // stable: own PIC first, then lane order
        return (ordered.ToList(), totals);
    }

    /// <summary>Lane order of s18.4: group, then days overdue desc, due date asc, name.</summary>
    public static IOrderedEnumerable<FacRow> LaneOrder(IEnumerable<FacRow> rows) =>
        rows.OrderBy(r => r.Group).ThenByDescending(r => r.Due.DaysOverdue ?? 0).ThenBy(r => r.DueOn is null).ThenBy(r => r.DueOn)
            .ThenBy(r => r.Job.Name, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Job.Number, StringComparer.Ordinal);

    public async Task<object> ListAsync(FacJobFilter f, Guid caller, int limit, string? cursor, CancellationToken ct)
    {
        limit = Math.Clamp(limit, 1, 200);
        var offset = 0;
        if (cursor is not null && (!int.TryParse(cursor, out offset) || offset < 0)) throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.");
        var (rows, totals) = await FilteredAsync(f, caller, ct);
        var page = rows.Skip(offset).Take(limit).Select(r => r.Summary).ToList();
        var next = offset + limit < rows.Count ? (offset + limit).ToString(System.Globalization.CultureInfo.InvariantCulture) : null;
        var settings = await FacData.SettingsAsync(db, ct);
        return new { items = page, nextCursor = next, total = rows.Count, totals, businessDate = BusinessDate.Text(FacData.Today(clock)), dueSoonDays = settings.DueSoonDays };
    }

    /// <summary>
    /// Job detail (s4.22): summary, timeline newest first and the 14 most recent previous cycles. A caller with fac.dashboard.view but
    /// without fac.jobs.view may read only an active job shown on the dashboard (D-140, D-159); anything else is 404 for them.
    /// </summary>
    public async Task<object> DetailAsync(Guid jobId, FacCaller caller, CancellationToken ct)
    {
        var job = await db.FacJobs.AsNoTracking().SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The FAC job was not found.");
        var full = caller.Has(EqFeatures.FacJobsView);
        if (!full && (job.State != FacJobStates.Active || !job.ShowOnDashboard)) throw EqProblemException.NotFound("The FAC job was not found.");
        var row = (await RowsAsync([job], ct)).Single();
        var today = FacData.Today(clock);
        var admin = caller.Has(EqFeatures.FacWorkAdmin);

        var cycles = await db.FacCycles.AsNoTracking().Where(c => c.FacJobId == jobId).ToListAsync(ct);
        var seqById = cycles.ToDictionary(c => c.Id, c => c.Sequence);
        var updates = await db.FacProgressUpdates.AsNoTracking().Where(u => u.FacJobId == jobId).ToListAsync(ct);
        var photos = await db.FacPhotos.AsNoTracking().Where(p => p.FacJobId == jobId).ToListAsync(ct);
        var holds = await db.FacHoldEvents.AsNoTracking().Where(h => h.FacJobId == jobId).ToListAsync(ct);
        var corrections = await db.FacCorrections.AsNoTracking().Where(c => c.FacJobId == jobId).ToListAsync(ct);
        var idText = jobId.ToString();
        var masters = await db.AuditEntries.AsNoTracking().Where(a => a.EntityType == "FacJob" && a.EntityId == idText).ToListAsync(ct);
        var actorIds = updates.Select(u => u.ActorProfileId).Concat(holds.Select(h => h.ActorProfileId)).Concat(corrections.Select(c => (Guid?)c.ActorProfileId))
            .Concat(masters.Select(m => m.ActorProfileId)).Concat(photos.Select(p => (Guid?)p.UploadedByProfileId)).Concat(photos.Select(p => p.RemovedByProfileId))
            .Where(x => x != null).Select(x => x!.Value).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(p => actorIds.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        object? Who(Guid? id) => id is { } v ? new { profileId = v, displayName = names.GetValueOrDefault(v, "Unknown profile") } : null;
        var latestActive = updates.Where(u => u.State == FacUpdateStates.Active).OrderByDescending(u => u.Ordinal).FirstOrDefault();

        object PhotoView(FacPhoto p) => new
        {
            photoId = p.Id, purpose = p.Purpose, state = p.State, width = p.Width, height = p.Height, uploadedBy = Who(p.UploadedByProfileId), uploadedUtc = p.UploadedUtc,
            thumbUrl = p.State == FacPhotoStates.Removed && !admin ? null : FacData.ThumbUrl(p.Id),
            fullUrl = p.State == FacPhotoStates.Removed && !admin ? null : FacData.FullUrl(p.Id),
            removal = p.State == FacPhotoStates.Removed ? new { by = Who(p.RemovedByProfileId), utc = p.RemovedUtc, reason = p.RemovedReason } : null,
            canRemove = p.State != FacPhotoStates.Removed && (admin || (caller.Has(EqFeatures.FacWork) && p.UploadedByProfileId == caller.ProfileId && BusinessDate.Of(p.UploadedUtc) == today)),
        };

        var timeline = new List<(DateTime Utc, int Order, object Item)>();
        foreach (var u in updates)
            timeline.Add((u.RecordedUtc, u.Ordinal, new
            {
                entry = "update", id = u.Id, ordinal = u.Ordinal, utc = u.RecordedUtc, who = Who(u.ActorProfileId), kind = u.Kind, quantity = u.Quantity, workDate = BusinessDate.Text(u.WorkDate),
                note = u.Note, completesCycle = u.CompletesCycle, state = u.State, undoneUtc = u.UndoneUtc, cycleSequence = seqById.GetValueOrDefault(u.FacCycleId),
                photos = photos.Where(p => p.FacProgressUpdateId == u.Id).OrderBy(p => p.UploadedUtc).Select(PhotoView).ToList(),
                canUndo = caller.Has(EqFeatures.FacWork) && u.State == FacUpdateStates.Active && u.Kind != FacUpdateKinds.ImportOpening && u.ActorProfileId == caller.ProfileId
                    && BusinessDate.Of(u.RecordedUtc) == today && latestActive?.Id == u.Id,
            }));
        foreach (var h in holds)
            timeline.Add((h.OccurredUtc, 0, new { entry = h.Kind, id = h.Id, utc = h.OccurredUtc, who = Who(h.ActorProfileId), reason = h.Reason, imported = h.ActorProfileId is null }));
        foreach (var c in corrections)
            timeline.Add((c.OccurredUtc, 0, new { entry = "correction", id = c.Id, utc = c.OccurredUtc, who = Who(c.ActorProfileId), reason = c.Reason, cycleSequence = seqById.GetValueOrDefault(c.FacCycleId), items = JsonDocument.Parse(c.ItemsJson).RootElement.Clone() }));
        foreach (var m in masters.Where(m => m.Action is not ("fac.progress" or "fac.doneToday" or "fac.doneThisWeek" or "fac.undo" or "fac.hold" or "fac.release" or "fac.correction")))
            timeline.Add((m.OccurredUtc, 0, new
            {
                entry = "master", id = m.Id, utc = m.OccurredUtc, who = Who(m.ActorProfileId), action = m.Action, reason = m.Reason,
                before = m.BeforeJson is null ? (JsonElement?)null : JsonDocument.Parse(m.BeforeJson).RootElement.Clone(),
                after = m.AfterJson is null ? (JsonElement?)null : JsonDocument.Parse(m.AfterJson).RootElement.Clone(),
            }));

        var currentId = row.Current?.Id;
        var previous = cycles.Where(c => c.Id != currentId && c.WorkState != FacWorkStates.Voided
                && (c.WorkState == FacWorkStates.Completed || (c.Basis == FacCycleBases.Period && c.PeriodEnd < today)))
            .OrderByDescending(c => c.Sequence).ToList();
        var jobPhotos = photos.Where(p => p.Purpose == FacPhotoPurposes.JobPicture).OrderByDescending(p => p.UploadedUtc).Select(PhotoView).ToList();
        return new
        {
            job = row.Summary,
            timeline = timeline.OrderByDescending(t => t.Utc).ThenByDescending(t => t.Order).Select(t => t.Item).ToList(),
            previousCycles = previous.Take(FacRules.PreviousCyclesShown).Select(CycleView).ToList(),
            moreCycles = previous.Count > FacRules.PreviousCyclesShown,
            jobPictures = full ? jobPhotos : [],
            readOnly = !caller.Has(EqFeatures.FacWork),
        };
    }

    public static object CycleView(FacCycle c)
    {
        var missed = c.Basis == FacCycleBases.Period && c.WorkState != FacWorkStates.Completed;
        var (onTime, late) = FacRules.Timeliness(c.CompletedOn, c.Basis == FacCycleBases.Period ? c.PeriodEnd : c.DueOn, missed);
        return new
        {
            id = c.Id, sequence = c.Sequence, basis = c.Basis, periodStart = BusinessDate.Text(c.PeriodStart), periodEnd = BusinessDate.Text(c.PeriodEnd),
            dueOn = BusinessDate.Text(c.DueOn), dueBasis = c.DueBasis, periodOrDue = BusinessDate.Text(c.Basis == FacCycleBases.Period ? c.PeriodStart : c.DueOn),
            completedOn = BusinessDate.Text(c.CompletedOn), completedQuantity = c.CompletedQuantity, targetQuantity = c.TargetQuantity, workState = c.WorkState,
            onTime, lateDays = late, openedReason = c.OpenedReason, version = Convert.ToBase64String(c.RowVersion),
        };
    }

    public async Task<object> CyclesAsync(Guid jobId, int limit, string? cursor, CancellationToken ct)
    {
        if (!await db.FacJobs.AnyAsync(j => j.Id == jobId, ct)) throw EqProblemException.NotFound("The FAC job was not found.");
        limit = Math.Clamp(limit, 1, 200);
        var offset = 0;
        if (cursor is not null && (!int.TryParse(cursor, out offset) || offset < 0)) throw new EqProblemException(400, "invalid_cursor", "The cursor is not valid.");
        var all = await db.FacCycles.AsNoTracking().Where(c => c.FacJobId == jobId).OrderByDescending(c => c.Sequence).ToListAsync(ct);
        var page = all.Skip(offset).Take(limit).Select(CycleView).ToList();
        return new { items = page, nextCursor = offset + limit < all.Count ? (offset + limit).ToString(System.Globalization.CultureInfo.InvariantCulture) : null, total = all.Count };
    }

    /// <summary>Active lists and the FAC Team users selectable as PIC (display names only).</summary>
    public async Task<object> ListsViewAsync(CancellationToken ct)
    {
        var picks = await (from p in db.UserProfiles.AsNoTracking()
                           where p.IsActive && db.UserProfileRoles.Any(r => r.ProfileId == p.ProfileId && r.RoleCode == EqRoles.FacTeam)
                           orderby p.DisplayName
                           select new { profileId = p.ProfileId, displayName = p.DisplayName }).ToListAsync(ct);
        var typedPics = await db.FacJobs.AsNoTracking().Where(j => j.PicName != null).Select(j => j.PicName!).Distinct().ToListAsync(ct);
        var settings = await FacData.SettingsAsync(db, ct);
        return new
        {
            disciplines = await db.FacDisciplines.AsNoTracking().Where(d => d.IsActive).OrderBy(d => d.SortOrder).ThenBy(d => d.Name).Select(d => new { code = d.Code, name = d.Name }).ToListAsync(ct),
            types = await db.FacJobTypes.AsNoTracking().Where(t => t.IsActive).OrderBy(t => t.SortOrder).ThenBy(t => t.Name).Select(t => new { code = t.Code, name = t.Name, icon = t.Icon }).ToListAsync(ct),
            frequencies = await db.FacFrequencies.AsNoTracking().Where(f => f.IsActive).OrderBy(f => f.SortOrder).ThenBy(f => f.Label)
                .Select(f => new { code = f.Code, label = f.Label, kind = f.Kind, intervalMonths = f.IntervalMonths, intervalDays = f.IntervalDays, cycleBasis = f.CycleBasis }).ToListAsync(ct),
            picUsers = picks,
            picNames = typedPics.Order(StringComparer.OrdinalIgnoreCase).Select(n => new { token = "name-" + FacData.NameSlug(n), name = n }).ToList(),
            modes = new[] { new { code = FacModes.InHouse, label = "In-house" }, new { code = FacModes.Outsource, label = "Outsource" } },
            kinds = new[] { new { code = FacKinds.Recurring, label = "Recurring" }, new { code = FacKinds.OneTime, label = "One time" }, new { code = FacKinds.Continuous, label = "Continuous" } },
            dueSoonDays = settings.DueSoonDays,
            businessDate = BusinessDate.Text(FacData.Today(clock)),
        };
    }
}
