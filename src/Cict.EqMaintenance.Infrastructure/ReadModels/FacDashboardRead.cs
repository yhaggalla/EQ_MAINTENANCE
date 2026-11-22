using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.ReadModels;

/// <summary>All dashboard blocks share the FAC Jobs computed rows and the shown/filter population (DATA s18.4).</summary>
public sealed class FacDashboardRead(EqDbContext db, IClock clock, FacQuery query)
{
    public Task<long> VersionAsync(CancellationToken ct) => db.FacDataVersions.AsNoTracking().Where(v => v.Id == 1).Select(v => v.Version).SingleOrDefaultAsync(ct);

    public async Task<object> ReadAsync(FacJobFilter filter, string? focus, long version, CancellationToken ct)
    {
        var now = clock.UtcNow;
        var today = FacData.Today(clock);
        var settings = await FacData.SettingsAsync(db, ct);
        var (population, _) = await query.FilteredAsync(filter with { View = "all", State = "all", Display = "shown", Status = null, Flag = null }, Guid.Empty, ct);
        var active = population.Where(r => r.Job.State == FacJobStates.Active).ToList();
        var ids = population.Select(r => r.Job.Id).ToList();
        var activeIds = active.Select(r => r.Job.Id).ToList();
        var disciplines = await db.FacDisciplines.AsNoTracking().Where(d => d.IsActive).OrderBy(d => d.SortOrder).ThenBy(d => d.Code).ToListAsync(ct);
        // Historical ratios/trend retain eligible shown work even when its job later closes or deactivates.
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        var trendStart = monday.AddDays(-21);
        var start = today.AddDays(-29) < trendStart ? today.AddDays(-29) : trendStart;
        var completed = await db.FacCycles.AsNoTracking().Where(c => ids.Contains(c.FacJobId) && c.WorkState == FacWorkStates.Completed && c.Basis == FacCycleBases.Rolling && c.CompletedOn >= start && c.CompletedOn <= today).ToListAsync(ct);
        var onTimeCycles = completed.Where(c => c.CompletedOn >= today.AddDays(-29) && c.DueOn != null).ToList();
        var onTime = onTimeCycles.Count(c => c.CompletedOn <= c.DueOn);
        var lastDone = population.ToDictionary(r => r.Job.Id, r => r.Job.LastDoneOn);
        string Group(FacRow r) => r.Group switch { 0 => "overdue", 1 => "onHold", 2 => "inProgress", 3 => "dueSoon", 4 => "pending", _ => lastDone[r.Job.Id] >= today.AddDays(-6) ? "completedRecently" : "upToDate" };
        bool Focus(FacRow r) => focus switch { "overdue" => r.Due.Overdue, "dueSoon" => r.Due.DueSoon, "inProgress" => r.Status == "inProgress", "completed" => r.Status == "completed", "onHold" => r.Status == "onHold", _ => true };
        var frequency = await db.FacFrequencies.AsNoTracking().ToDictionaryAsync(f => f.Id, ct);
        bool Daily(FacRow r) => r.Job.FrequencyId is { } fid && frequency.TryGetValue(fid, out var f) && r.Period && f.IntervalDays == 1;
        var daily = active.Where(Daily).ToList();
        var weekStartUtc = today.AddDays(-6).ToDateTime(TimeOnly.MinValue).AddMinutes(-330);
        var updates = await db.FacProgressUpdates.AsNoTracking().Where(u => activeIds.Contains(u.FacJobId) && u.State == FacUpdateStates.Active && u.Kind != FacUpdateKinds.ImportOpening && u.RecordedUtc >= weekStartUtc).OrderByDescending(u => u.RecordedUtc).Take(20).ToListAsync(ct);
        var holds = await db.FacHoldEvents.AsNoTracking().Where(h => activeIds.Contains(h.FacJobId) && h.OccurredUtc >= weekStartUtc).OrderByDescending(h => h.OccurredUtc).Take(20).ToListAsync(ct);
        var proof = await (from p in db.FacPhotos.AsNoTracking() join u in db.FacProgressUpdates on p.FacProgressUpdateId equals u.Id
                           where activeIds.Contains(p.FacJobId) && p.Purpose == "completion" && p.State == FacPhotoStates.Active && u.State == FacUpdateStates.Active
                           orderby p.UploadedUtc descending, p.Id
                           select new { p.Id, p.FacJobId, p.UploadedByProfileId, u.WorkDate }).Take(12).ToListAsync(ct);
        var actors = updates.Select(u => u.ActorProfileId).Concat(holds.Select(h => h.ActorProfileId)).Concat(proof.Select(p => (Guid?)p.UploadedByProfileId)).Where(x => x != null).Select(x => x!.Value).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(p => actors.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        string Who(Guid? id) => id is { } v ? names.GetValueOrDefault(v, "Unknown profile") : "Imported record";
        var jobs = active.ToDictionary(r => r.Job.Id, r => r.Job);
        object Job(Guid id) => new { id, name = jobs[id].Name };
        var ticker = updates.Select(u => new { utc = u.RecordedUtc, who = Who(u.ActorProfileId), job = Job(u.FacJobId), kind = u.CompletesCycle ? "completed" : "progress", quantity = (int?)u.Quantity })
            .Concat(holds.Select(h => new { utc = h.OccurredUtc, who = Who(h.ActorProfileId), job = Job(h.FacJobId), kind = h.Kind, quantity = (int?)null })).OrderByDescending(x => x.utc).Take(20).ToList();
        var codes = disciplines.Select(d => d.Code).ToList();
        var rowByJob = population.ToDictionary(r => r.Job.Id);
        return new
        {
            generatedUtc = now, businessDate = today, dataVersion = version,
            filters = new { discipline = filter.Discipline, type = filter.Type, mode = filter.Mode, pic = filter.Pic, q = filter.Q, focus },
            settings = new { refreshSeconds = settings.DashboardRefreshSeconds, scrollPixelsPerSecond = settings.DashboardScrollPixelsPerSecond, reducedMotionPageSeconds = 8, dueSoonDays = settings.DueSoonDays },
            kpis = new { totalActive = active.Count, completedThisCycle = active.Count(r => r.Status == "completed"), inProgress = active.Count(r => r.Status == "inProgress"), onHold = active.Count(r => r.Status == "onHold"), overdue = active.Count(r => r.Due.Overdue), dueSoon = active.Count(r => r.Due.DueSoon), onTimePercent30d = onTimeCycles.Count == 0 ? (decimal?)null : Math.Round(100m * onTime / onTimeCycles.Count, 1), onTimeBasis = new { onTime, total = onTimeCycles.Count }, todaysChecks = new { done = daily.Count(r => r.Status == "completed"), total = daily.Count } },
            lanes = disciplines.Where(d => filter.Discipline == null || d.Code == filter.Discipline).Select(d =>
            {
                var lane = active.Where(r => r.Discipline == d.Code).ToList();
                return new { discipline = new { code = d.Code, name = d.Name }, completionPercent = lane.Count == 0 ? (decimal?)null : Math.Round(100m * lane.Count(r => r.Status == "completed") / lane.Count, 1), counts = new { active = lane.Count, completed = lane.Count(r => r.Status == "completed") },
                    rows = lane.OrderBy(r => Array.IndexOf(new[] { "overdue", "onHold", "inProgress", "dueSoon", "pending", "completedRecently", "upToDate" }, Group(r))).ThenByDescending(r => r.Due.DaysOverdue ?? 0).ThenBy(r => r.DueOn is null).ThenBy(r => r.DueOn).ThenBy(r => r.Job.Name).ThenBy(r => r.Job.Number).Where(Focus).Select(r => new { group = Group(r), job = r.Summary, progress = new { completed = r.CompletedQuantity, target = r.TargetQuantity, percent = FacRules.Percent(r.CompletedQuantity, r.TargetQuantity) }, due = new { label = r.Due.Overdue ? "overdueDays" : r.Period ? (Daily(r) ? "dueToday" : "dueThisWeek") : r.DueOn is null ? "none" : r.Due.DueInDays == 0 ? "dueToday" : "dueInDays", days = r.Due.Overdue ? r.Due.DaysOverdue : r.Due.DueInDays, dueOn = r.DueOn } }) };
            }),
            ticker, latestProof = proof.Select(p => new { photoId = p.Id, thumbUrl = FacData.ThumbUrl(p.Id), job = Job(p.FacJobId), workDate = p.WorkDate, who = Who(p.UploadedByProfileId) }),
            dueLoad = new { excludes = "dailyAndWeeklyChecks", weeks = Enumerable.Range(0, 8).Select(w => { var from = monday.AddDays(w * 7); return new { weekStart = from, byDiscipline = codes.ToDictionary(c => c, c => active.Count(r => r.Discipline == c && !r.Period && r.DueOn >= today && r.DueOn >= from && r.DueOn < from.AddDays(7))) }; }) },
            completionTrend = new { excludes = "dailyAndWeeklyChecks", includesCurrentWeekToDate = true, weeks = Enumerable.Range(0, 4).Select(w => { var from = trendStart.AddDays(w * 7); var end = w == 3 ? today : from.AddDays(6); return new { weekStart = from, weekEnd = end, byDiscipline = codes.ToDictionary(c => c, c => completed.Count(x => x.CompletedOn >= from && x.CompletedOn <= end && rowByJob[x.FacJobId].Discipline == c)) }; }) },
        };
    }
}
