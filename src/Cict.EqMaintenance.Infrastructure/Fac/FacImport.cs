using System.Text.Json;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Fac;

// The normalised seed schema (documents/prompt-pack/reference/fac-job-list.json, schemaVersion 1).
public sealed record FacSeedFrequency(string Code, string Label, int? IntervalMonths, int? IntervalDays);
public sealed record FacSeedIssue(int[] Rows, string Issue);
public sealed record FacSeedCounts(int SheetRows, int ImportJobs);
public sealed record FacSeedJob(int SourceRow, int? SplitIndex, string? Discipline, string? Type, string? Name, string? FrequencyText, string? FrequencyCode,
    int? IntervalMonths, int? IntervalDays, int? Quantity, int? ImportQuantity, string? Kind, string? Pic, string? Mode, string? LastDone, string? SheetNextDate,
    string? SheetStatus, int? SheetCompletedQty, string? Remarks, string[]? Issues);
public sealed record FacSeed(int SchemaVersion, string? Source, string? SourceSha256, string? Note, FacSeedFrequency[]? Frequencies, FacSeedIssue[]? KnownSourceIssues, FacSeedCounts? Counts, FacSeedJob[]? Jobs);

/// <summary>
/// One-time, reviewable FAC master-list import (DATA_CONTRACT s17.9, FAC01, FAC02, D-117, D-118). Preview writes nothing and returns
/// every row's saved form, opening state, action and issues with a hash; confirm recomputes the preview under an application lock,
/// refuses a stale hash or a set that already has progress, and writes lists, jobs, opening cycles/holds, the batch and the audit in
/// one transaction. Sheet status, percentages and next dates are never stored as typed values; blank quantity imports as 1.
/// </summary>
public sealed class FacImport(EqDbContext db, IClock clock, IFileStore store)
{
    public const string BundledResource = "Cict.EqMaintenance.FacJobList.json";
    public const long MaxUploadBytes = 2L * 1024 * 1024;
    public Task LockAsync(CancellationToken ct) => FacData.AppLockAsync(db, "fac-import", ct);

    private static readonly JsonSerializerOptions SeedJson = new(JsonSerializerDefaults.Web);

    public sealed record Source(string Kind, byte[] Bytes, Guid? UploadId);

    public static byte[] BundledBytes()
    {
        using var s = typeof(FacImport).Assembly.GetManifestResourceStream(BundledResource) ?? throw new InvalidOperationException("The bundled FAC job list is missing from the build.");
        using var m = new MemoryStream();
        s.CopyTo(m);
        return m.ToArray();
    }

    /// <summary>Resolves the request's source: "bundled" or { uploadId } staged by the same Admin (24 h).</summary>
    public async Task<Source> ResolveAsync(JsonElement source, Guid actor, CancellationToken ct)
    {
        if (source.ValueKind == JsonValueKind.String && source.GetString() == "bundled") return new Source("bundledReference", BundledBytes(), null);
        if (source.ValueKind == JsonValueKind.Object && source.EnumerateObject().Count() == 1 && source.TryGetProperty("uploadId", out var idEl) && idEl.TryGetGuid(out var uploadId))
        {
            var u = await db.FacUploads.AsNoTracking().SingleOrDefaultAsync(x => x.Id == uploadId && x.Purpose == FacUploadPurposes.ImportJson, ct);
            if (u is null || u.UploaderProfileId != actor || u.ExpiresUtc <= clock.UtcNow) throw new EqProblemException(422, "upload_invalid", "The uploaded import file was not found or has expired.");
            await using var s = await store.OpenReadAsync(u.StorageKey, ct) ?? throw new EqProblemException(422, "upload_invalid", "The uploaded import file is not available.");
            using var m = new MemoryStream();
            await s.CopyToAsync(m, ct);
            return new Source("uploadedJson", m.ToArray(), uploadId);
        }
        throw EqProblemException.Validation("source", "Use \"bundled\" or { \"uploadId\": \"...\" }.");
    }

    // ================================================================ upload (s4.26)
    public async Task<(Guid Id, string Key, string Sha)> StageJsonAsync(byte[] bytes, CancellationToken ct)
    {
        Parse(bytes); // refuses anything that is not a schema-1 seed before it is stored
        var id = Guid.CreateVersion7();
        var key = $"staging/{id:N}/import.json";
        using var m = new MemoryStream(bytes, false);
        try { await store.WriteAsync(key, m, ct); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException)
        {
            throw new EqProblemException(503, "storage_unavailable", "The protected file store is not available. Try again later.");
        }
        return (id, key, Hashing.Sha256Hex(bytes));
    }

    public async Task<CommandOutcome> RecordUploadAsync(ActorContext actor, Guid id, string key, string sha, long length, string name, CancellationToken ct)
    {
        var now = clock.UtcNow;
        db.FacUploads.Add(new FacUpload
        {
            Id = id, Purpose = FacUploadPurposes.ImportJson, UploaderProfileId = actor.ProfileId, StorageKey = key, Sha256 = sha, ContentType = "application/json",
            Bytes = length, OriginalFileName = name, CreatedUtc = now, ExpiresUtc = now + FacPhotos.StagingLifetime,
        });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, new { uploadId = id, sha256 = sha, expiresUtc = now + FacPhotos.StagingLifetime });
    }

    public static FacSeed Parse(byte[] bytes)
    {
        FacSeed? seed;
        try { seed = JsonSerializer.Deserialize<FacSeed>(bytes, SeedJson); }
        catch (JsonException) { throw EqProblemException.Validation("source", "The file is not a FAC job list (schema version 1)."); }
        if (seed is null || seed.SchemaVersion != 1 || seed.Jobs is null || seed.Frequencies is null || seed.Counts is null)
            throw EqProblemException.Validation("source", "The file is not a FAC job list (schema version 1).");
        if (seed.Jobs.Length != seed.Counts.ImportJobs || seed.Jobs.Select(j => j.SourceRow).Distinct().Count() != seed.Counts.SheetRows)
            throw EqProblemException.Validation("source", $"The counts do not match: {seed.Jobs.Length} jobs from {seed.Jobs.Select(j => j.SourceRow).Distinct().Count()} rows, expected {seed.Counts.ImportJobs} from {seed.Counts.SheetRows}.");
        if (seed.Jobs.GroupBy(j => (j.SourceRow, j.SplitIndex)).Any(g => g.Count() > 1)) throw EqProblemException.Validation("source", "A source row and split index appear twice.");
        if (seed.Frequencies.GroupBy(f => f.Code).Any(g => g.Count() > 1)) throw EqProblemException.Validation("source", "A frequency code appears twice.");
        foreach (var f in seed.Frequencies)
        {
            // Validate source list definitions before preview/confirm can reach dictionary or SQL writes.
            _ = FacAdmin.Frequency(Guid.Empty, f.Code, f.Label, f.Code == "running-hours" ? FacFrequencyKinds.RunningHours : f.Code == "as-required" ? FacFrequencyKinds.AsRequired : FacFrequencyKinds.Interval,
                f.IntervalMonths is > 0 ? f.IntervalMonths : null, f.IntervalDays is > 0 ? f.IntervalDays : null,
                f.IntervalMonths is not > 0 && f.IntervalDays is 1 or 7 ? FacCycleBases.Period : FacCycleBases.Rolling, 0);
        }
        return seed;
    }

    // ================================================================ preview (writes nothing)
    public sealed record SavedForm(string DisciplineCode, string DisciplineName, string TypeCode, string TypeName, string Name, string? FrequencyCode, string? FrequencyLabel,
        int Quantity, string Kind, string? PicName, string? Mode, string? LastDoneOn, string? Remarks);

    public sealed record Opening(string Status, string? DueOn, int CompletedQuantity, int TargetQuantity, bool OnHold, string? HoldReason, bool Period);

    public sealed record Row(int SourceRow, int? SplitIndex, string Action, SavedForm SavedForm, Opening OpeningState, List<string> Issues, Guid? JobId, string? Number, string FormHash, FacSeedJob Seed);

    public sealed record Preview(string PreviewHash, string SourceSha256, string? SheetSha256, string SourceKind, object Counts, bool Locked, List<Row> Rows,
        List<object> MissingFromSource, FacSeedIssue[] KnownSourceIssues, FacSeed Seed);

    private static string DisciplineCode(string name) => FacData.NameSlug(name);

    private static (SavedForm Form, List<string> Problems) Form(FacSeedJob j, Dictionary<string, FacSeedFrequency> frequencies)
    {
        var problems = new List<string>();
        var disc = (j.Discipline ?? "").Trim();
        if (disc.Length == 0) problems.Add("unknown-discipline");
        var type = (j.Type ?? "").Trim();
        if (type is not ("Inspection" or "Service")) problems.Add("unknown-type");
        FacSeedFrequency? f = null;
        if (j.FrequencyCode is { } fc && !frequencies.TryGetValue(fc, out f)) problems.Add("unknown-frequency");
        var kind = j.Kind switch { "recurring" or null => FacKinds.Recurring, "one-time" => FacKinds.OneTime, "continuous" => FacKinds.Continuous, _ => "?" };
        if (kind == "?") { problems.Add("unknown-kind"); kind = FacKinds.Recurring; }
        string? mode = null;
        try { mode = FacData.ModeFromText(j.Mode); } catch (FormatException) { problems.Add("unknown-mode"); }
        var name = (j.Name ?? "").Trim();
        if (name.Length == 0 || name.Length > FacRules.MaxNameLength) problems.Add("invalid-name");
        var qty = j.ImportQuantity ?? j.Quantity ?? 1;
        if (qty < 1 || qty > FacRules.MaxQuantity) { problems.Add("invalid-quantity"); qty = 1; }
        var form = new SavedForm(DisciplineCode(disc), disc, type.ToLowerInvariant(), type, name, f?.Code, f?.Label, qty, kind,
            string.IsNullOrWhiteSpace(j.Pic) ? null : j.Pic.Trim(), mode, j.LastDone, string.IsNullOrWhiteSpace(j.Remarks) ? null : j.Remarks.Trim());
        return (form, problems);
    }

    private static bool IsPeriodCode(FacSeedFrequency? f, string kind) => f is { IntervalDays: 1 or 7, IntervalMonths: null or 0 } && kind == FacKinds.Recurring;

    private static Opening OpeningFor(SavedForm form, FacSeedJob seed, FacSeedFrequency? f, bool holdRow, List<string> issues)
    {
        var period = IsPeriodCode(f, form.Kind);
        DateOnly? last = null;
        if (form.LastDoneOn is { } t)
        {
            if (DateOnly.TryParseExact(t, "yyyy-MM-dd", out var parsed)) last = parsed;
            else issues.Add("invalid-last-done-date");
        }
        string? due = null;
        if (!period && form.Kind == FacKinds.Recurring && f is not null && f.Code is not ("running-hours" or "as-required")
            && FacRules.HasInterval(f.IntervalMonths, f.IntervalDays) && last is { } l)
            due = BusinessDate.Text(FacRules.AddInterval(l, f.IntervalMonths, f.IntervalDays));
        var done = 0;
        if (seed.SheetStatus == "Pending" && seed.SheetCompletedQty is > 0)
        {
            if (period) issues.Add("opening-progress-ignored-for-period-job");
            else done = Math.Min(seed.SheetCompletedQty.Value, form.Quantity);
        }
        var hold = holdRow && form.Remarks is not null;
        var status = hold ? "onHold" : done > 0 ? "inProgress" : "pending";
        return new Opening(status, due, done, form.Quantity, hold, hold ? Trim(form.Remarks!, 500) : null, period);
    }

    private static string Trim(string s, int max) => s.Length <= max ? s : s[..max];

    private static string FormHash(SavedForm f) => Hashing.Sha256Hex(Json.Serialize(new
    {
        f.DisciplineCode, f.TypeCode, f.Name, f.FrequencyCode, f.Quantity, f.Kind, f.PicName, f.Mode, f.LastDoneOn, f.Remarks,
    }));

    /// <summary>The saved form a job currently holds (to detect Admin edits since the import).</summary>
    private static string CurrentHash(FacJob j, Dictionary<Guid, FacDiscipline> d, Dictionary<Guid, FacJobType> t, Dictionary<Guid, FacFrequency> f) =>
        j.PicProfileId is not null ? "assigned-profile" : Hashing.Sha256Hex(Json.Serialize(new
        {
            DisciplineCode = d[j.DisciplineId].Code, TypeCode = t[j.TypeId].Code, j.Name, FrequencyCode = j.FrequencyId is { } x ? f[x].Code : null, j.Quantity, j.Kind,
            j.PicName, j.Mode, LastDoneOn = BusinessDate.Text(j.OpeningLastDoneOn), j.Remarks,
        }));

    public async Task<bool> LockedAsync(CancellationToken ct) =>
        await db.FacProgressUpdates.AnyAsync(u => u.Kind != FacUpdateKinds.ImportOpening && db.FacJobs.Any(j => j.Id == u.FacJobId && j.DataOrigin == FacOrigins.FacImport), ct);

    public async Task<Preview> PreviewAsync(Source source, CancellationToken ct)
    {
        var seed = Parse(source.Bytes);
        var frequencies = seed.Frequencies!.ToDictionary(f => f.Code, StringComparer.Ordinal);
        var known = seed.KnownSourceIssues ?? [];
        var holdRows = known.Where(k => k.Issue.Contains("on hold", StringComparison.OrdinalIgnoreCase)).SelectMany(k => k.Rows).ToHashSet();
        var jobs = await db.FacJobs.AsNoTracking().Where(j => j.DataOrigin == FacOrigins.FacImport).ToListAsync(ct);
        var byKey = jobs.ToDictionary(j => (j.SourceRow!.Value, j.SourceSplitIndex));
        var d = await db.FacDisciplines.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var t = await db.FacJobTypes.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var fq = await db.FacFrequencies.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var rows = new List<Row>();
        foreach (var j in seed.Jobs!.OrderBy(j => j.SourceRow).ThenBy(j => j.SplitIndex ?? -1))
        {
            var (form, problems) = Form(j, frequencies);
            var issues = new List<string>(j.Issues ?? []);
            issues.AddRange(problems);
            issues.AddRange(known.Where(k => k.Rows.Contains(j.SourceRow)).Select(k => "known: " + k.Issue));
            if (j.SheetStatus == "Pending" && j.SheetCompletedQty is { } sq && sq >= form.Quantity) issues.Add("completed-quantity-at-target-on-pending-row");
            if ((j.Name ?? "").Contains('�') || (j.Remarks ?? "").Contains('�')) issues.Add("replacement-character-in-text");
            if (j.SheetNextDate is { } nd && nd != "formula") issues.Add("sheet-next-date-ignored");
            if (holdRows.Contains(j.SourceRow) && form.Remarks is not null) issues.Add("opens-on-hold-with-remark");
            var opening = OpeningFor(form, j, form.FrequencyCode is { } c ? frequencies[c] : null, holdRows.Contains(j.SourceRow), issues);
            var hash = FormHash(form);
            string action;
            FacJob? existing = byKey.GetValueOrDefault((j.SourceRow, j.SplitIndex));
            if (existing is null) action = "create";
            else if (hash == existing.ImportedValuesHash) action = "unchanged";
            else action = CurrentHash(existing, d, t, fq) == existing.ImportedValuesHash ? "update" : "conflict";
            rows.Add(new Row(j.SourceRow, j.SplitIndex, action, form, opening, issues, existing?.Id, existing?.Number, hash, j));
        }
        var keys = seed.Jobs!.Select(j => (j.SourceRow, j.SplitIndex)).ToHashSet();
        var missing = jobs.Where(j => !keys.Contains((j.SourceRow!.Value, j.SourceSplitIndex)))
            .OrderBy(j => j.SourceRow).Select(j => (object)new { sourceRow = j.SourceRow, splitIndex = j.SourceSplitIndex, jobId = j.Id, number = j.Number, name = j.Name, state = j.State }).ToList();
        var sourceSha = Hashing.Sha256Hex(source.Bytes);
        var previewHash = Hashing.Sha256Hex(Json.Serialize(new
        {
            sourceSha,
            rows = rows.Select(r => new { r.SourceRow, r.SplitIndex, r.Action, r.FormHash, r.OpeningState }),
            current = jobs.OrderBy(j => j.Id).Select(j => new { j.Id, version = Convert.ToBase64String(j.RowVersion) }),
            lists = fq.Values.OrderBy(f => f.Id).Select(f => new { f.Id, version = Convert.ToBase64String(f.RowVersion) }),
            missing = missing.Count,
        }));
        var counts = new
        {
            sheetRows = seed.Counts!.SheetRows, jobs = rows.Count, create = rows.Count(r => r.Action == "create"), update = rows.Count(r => r.Action == "update"),
            unchanged = rows.Count(r => r.Action == "unchanged"), conflict = rows.Count(r => r.Action == "conflict"), missingFromSource = missing.Count,
            rowsWithIssues = rows.Count(r => r.Issues.Count > 0),
            byDiscipline = rows.GroupBy(r => r.SavedForm.DisciplineName).ToDictionary(g => g.Key, g => g.Count()),
            onHold = rows.Count(r => r.OpeningState.OnHold), inProgress = rows.Count(r => r.OpeningState.CompletedQuantity > 0), withDueDate = rows.Count(r => r.OpeningState.DueOn is not null),
        };
        return new Preview(previewHash, sourceSha, seed.SourceSha256, source.Kind, counts, await LockedAsync(ct), rows, missing, known, seed);
    }

    public static object View(Preview p) => new
    {
        previewHash = p.PreviewHash, sourceSha256 = p.SourceSha256, sheetSha256 = p.SheetSha256, sourceKind = p.SourceKind, counts = p.Counts, locked = p.Locked,
        knownSourceIssues = p.KnownSourceIssues, frequencies = p.Seed.Frequencies, missingFromSource = p.MissingFromSource,
        rows = p.Rows.Select(r => new
        {
            sourceRow = r.SourceRow, splitIndex = r.SplitIndex, action = r.Action, jobId = r.JobId, number = r.Number,
            savedForm = new
            {
                discipline = r.SavedForm.DisciplineName, type = r.SavedForm.TypeName, name = r.SavedForm.Name, frequency = r.SavedForm.FrequencyLabel, frequencyCode = r.SavedForm.FrequencyCode,
                sheetFrequency = r.Seed.FrequencyText, quantity = r.SavedForm.Quantity, sheetQuantity = r.Seed.Quantity, kind = r.SavedForm.Kind, picName = r.SavedForm.PicName,
                mode = r.SavedForm.Mode, lastDoneOn = r.SavedForm.LastDoneOn, remarks = r.SavedForm.Remarks,
            },
            openingState = new
            {
                status = r.OpeningState.Status, dueOn = r.OpeningState.DueOn, completedQuantity = r.OpeningState.CompletedQuantity, targetQuantity = r.OpeningState.TargetQuantity,
                onHold = r.OpeningState.OnHold, holdReason = r.OpeningState.HoldReason, periodCycles = r.OpeningState.Period,
            },
            sheet = new { status = r.Seed.SheetStatus, completedQuantity = r.Seed.SheetCompletedQty, nextDate = r.Seed.SheetNextDate },
            issues = r.Issues,
        }),
    };

    // ================================================================ confirm (one transaction)
    public async Task<CommandOutcome> ConfirmAsync(ActorContext actor, Source source, FacImportConfirmBody body, CancellationToken ct)
    {
        await FacData.AppLockAsync(db, "fac-import", ct);
        var p = await PreviewAsync(source, ct);
        if (!string.Equals(body.PreviewHash, p.PreviewHash, StringComparison.Ordinal))
            throw EqProblemException.Conflict("import_preview_stale", "The import changed since your preview. Preview again and review.", new { previewHash = p.PreviewHash });
        if (p.Locked) throw EqProblemException.Conflict("import_locked_by_progress", "Progress has been recorded on imported jobs, so the import cannot run again. Use the master list instead.");
        string[] invalid = ["unknown-discipline", "unknown-type", "unknown-frequency", "unknown-kind", "unknown-mode", "invalid-name", "invalid-quantity", "invalid-last-done-date"];
        if (p.Rows.Any(r => r.Issues.Any(invalid.Contains)))
            throw EqProblemException.Validation("source", "Fix the invalid source fields listed in the preview before confirming.");
        if ((body.Resolutions ?? []).GroupBy(r => (r.SourceRow, r.SplitIndex)).Any(g => g.Count() > 1))
            throw EqProblemException.Validation("resolutions", "Resolve a row only once.");
        var resolutions = (body.Resolutions ?? []).ToDictionary(r => (r.SourceRow, r.SplitIndex), r => r.Resolution);
        if (resolutions.Values.Any(v => v is not ("keepAdmin" or "takeSource"))) throw EqProblemException.Validation("resolutions", "keepAdmin or takeSource.");
        foreach (var key in resolutions.Keys)
            if (!p.Rows.Any(r => r.SourceRow == key.SourceRow && r.SplitIndex == key.SplitIndex && r.Action == "conflict"))
                throw EqProblemException.Validation("resolutions", $"Row {key.SourceRow} is not a conflict.");
        var now = clock.UtcNow;
        var today = BusinessDate.Of(now);

        // Lists: created when absent (disciplines in sheet order, the two types, the 12 frequencies).
        var disciplines = await db.FacDisciplines.ToDictionaryAsync(x => x.Code, ct);
        var sort = disciplines.Count == 0 ? 0 : disciplines.Values.Max(x => x.SortOrder);
        foreach (var name in p.Rows.Select(r => r.SavedForm.DisciplineName).Distinct())
        {
            var code = DisciplineCode(name);
            if (disciplines.ContainsKey(code)) continue;
            var x = new FacDiscipline { Id = Guid.CreateVersion7(), Code = code, Name = name, SortOrder = ++sort };
            db.FacDisciplines.Add(x); disciplines[code] = x;
        }
        var types = await db.FacJobTypes.ToDictionaryAsync(x => x.Code, ct);
        foreach (var (code, name, s) in new[] { ("inspection", "Inspection", 1), ("service", "Service", 2) })
            if (!types.ContainsKey(code)) { var x = new FacJobType { Id = Guid.CreateVersion7(), Code = code, Name = name, Icon = code, SortOrder = s }; db.FacJobTypes.Add(x); types[code] = x; }
        var freqs = await db.FacFrequencies.ToDictionaryAsync(x => x.Code, ct);
        var fsort = 0;
        foreach (var f in p.Seed.Frequencies!)
        {
            fsort++;
            if (freqs.ContainsKey(f.Code)) continue;
            var x = f.Code switch
            {
                "running-hours" => FacAdmin.Frequency(Guid.CreateVersion7(), f.Code, f.Label, FacFrequencyKinds.RunningHours, null, null, null, fsort),
                "as-required" => FacAdmin.Frequency(Guid.CreateVersion7(), f.Code, f.Label, FacFrequencyKinds.AsRequired, null, null, null, fsort),
                _ => FacAdmin.Frequency(Guid.CreateVersion7(), f.Code, f.Label, FacFrequencyKinds.Interval, f.IntervalMonths is > 0 ? f.IntervalMonths : null,
                    f.IntervalMonths is > 0 ? null : f.IntervalDays, f.IntervalMonths is not > 0 && f.IntervalDays is 1 or 7 ? FacCycleBases.Period : FacCycleBases.Rolling, fsort),
            };
            db.FacFrequencies.Add(x); freqs[f.Code] = x;
        }
        var batch = new FacImportBatch
        {
            Id = Guid.CreateVersion7(), SourceKind = p.SourceKind, SourceFileSha256 = p.SourceSha256, SheetSha256 = p.SheetSha256 ?? new string('0', 64),
            SchemaVersion = 1, PreviewHash = p.PreviewHash, ConfirmedByProfileId = actor.ProfileId, ConfirmedUtc = now,
            ResolutionsJson = Json.Serialize(resolutions.Select(r => new { sourceRow = r.Key.SourceRow, splitIndex = r.Key.SplitIndex, resolution = r.Value })),
        };
        db.FacImportBatches.Add(batch);
        await db.SaveChangesAsync(ct);

        int created = 0, updated = 0, unchanged = 0, reopened = 0;
        var skipped = new List<object>();
        var existingJobs = await db.FacJobs.Where(j => j.DataOrigin == FacOrigins.FacImport).ToDictionaryAsync(j => (j.SourceRow!.Value, j.SourceSplitIndex), ct);
        foreach (var r in p.Rows)
        {
            var resolution = resolutions.GetValueOrDefault((r.SourceRow, r.SplitIndex));
            if (r.Action == "conflict" && resolution is null) { skipped.Add(new { sourceRow = r.SourceRow, splitIndex = r.SplitIndex, reason = "conflict without resolution" }); continue; }
            var takeSource = r.Action is "create" or "update" || resolution == "takeSource";
            FacJob job;
            if (r.Action == "create")
            {
                job = new FacJob
                {
                    Id = Guid.CreateVersion7(), Number = await FacData.NextNumberAsync(db, ct), DataOrigin = FacOrigins.FacImport, SourceRow = r.SourceRow, SourceSplitIndex = r.SplitIndex,
                    CreatedByProfileId = actor.ProfileId, CreatedUtc = now, State = FacJobStates.Active,
                };
                db.FacJobs.Add(job);
                created++;
            }
            else job = existingJobs[(r.SourceRow, r.SplitIndex)];
            var before = r.Action == "create" ? null : new { job.Name, job.Quantity, job.Kind, job.FrequencyId, job.PicName, job.Mode, lastDoneOn = BusinessDate.Text(job.OpeningLastDoneOn), job.Remarks };
            if (takeSource)
            {
                var f = r.SavedForm;
                job.DisciplineId = disciplines[f.DisciplineCode].Id; job.TypeId = types[f.TypeCode].Id; job.Name = f.Name; job.FrequencyId = f.FrequencyCode is { } c ? freqs[c].Id : null;
                job.Quantity = f.Quantity; job.Kind = f.Kind; job.PicProfileId = null; job.PicName = f.PicName; job.Mode = f.Mode; job.Remarks = f.Remarks;
                job.OpeningLastDoneOn = f.LastDoneOn is { } l ? DateOnly.ParseExact(l, "yyyy-MM-dd") : null;
                job.ImportedValuesHash = r.FormHash;
                job.ImportBatchId = batch.Id;
                job.UpdatedUtc = now;
                if (r.Action != "create") updated++;
            }
            else unchanged++;
            // Same source after an Admin edit, and explicit keepAdmin, retain the full current master/cycle/hold state.
            // Applying the source opening quantities here could overwrite Admin dates or exceed a reduced target.
            if (!takeSource) continue;
            var frequency = job.FrequencyId is { } fid ? freqs.Values.Single(x => x.Id == fid) : null;
            var reset = await ApplyOpeningAsync(job, frequency, r, r.Action == "create", now, today, ct);
            if (reset) reopened++;
            // An unchanged row whose opening state is already in place is left untouched (no new version under its users).
            if (!takeSource && !reset) continue;
            if (!takeSource) { job.ImportBatchId = batch.Id; job.UpdatedUtc = now; }
            FacData.Audit(db, actor, now, r.Action == "create" ? "fac.import.create" : "fac.import.rerun", job.Id, null, before,
                new { batchId = batch.Id, r.SourceRow, r.SplitIndex, r.Action, resolution, job.Name, job.Quantity, job.Kind, opening = r.OpeningState.Status });
        }
        var counts = new { created, updated, unchanged, conflicts = p.Rows.Count(r => r.Action == "conflict"), skipped = skipped.Count, missingFromSource = p.MissingFromSource.Count, openingReset = reopened };
        batch.CountsJson = Json.Serialize(counts);
        AuditLog.Add(db, actor, now, "fac.import.confirm", "FacImportBatch", batch.Id.ToString(), null, null, null,
            new { p.SourceKind, sourceSha256 = p.SourceSha256, sheetSha256 = p.SheetSha256, p.PreviewHash, counts });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, new { batchId = batch.Id, sourceKind = p.SourceKind, sourceSha256 = p.SourceSha256, sheetSha256 = p.SheetSha256, counts, skipped, missingFromSource = p.MissingFromSource });
    }

    /// <summary>
    /// Opening state (D-118): replaces the previous opening cycle (voided, importRerun) unless it is already identical, then opens
    /// cycle 1/next with the due date from the last done date, the importOpening update for a Pending row with a completed quantity,
    /// and the imported hold. Returns true when the opening state was (re)written.
    /// </summary>
    private async Task<bool> ApplyOpeningAsync(FacJob job, FacFrequency? f, Row r, bool isNew, DateTime now, DateOnly today, CancellationToken ct)
    {
        var o = r.OpeningState;
        var cycles = isNew ? [] : await db.FacCycles.Where(c => c.FacJobId == job.Id && c.WorkState != FacWorkStates.Voided).ToListAsync(ct);
        var period = FacQuery.IsPeriod(f, job.Kind);
        var dueOn = o.DueOn is { } dt ? DateOnly.ParseExact(dt, "yyyy-MM-dd") : (DateOnly?)null;
        if (!isNew)
        {
            var same = job.IsOnHold == o.OnHold && job.HoldReason == o.HoldReason && job.LastDoneOn == job.OpeningLastDoneOn
                && (period ? cycles.Count == 0
                           : cycles.Count == 1 && cycles[0].Basis == FacCycleBases.Rolling && cycles[0].DueOn == dueOn && cycles[0].CompletedQuantity == o.CompletedQuantity
                             && cycles[0].TargetQuantity == o.TargetQuantity && cycles[0].OpenedReason is FacOpenedReasons.Import or FacOpenedReasons.ImportRerun);
            if (same) return false;
            foreach (var c in cycles) { c.WorkState = FacWorkStates.Voided; c.VoidedUtc = now; c.VoidedReason = "importRerun"; }
            var ids = cycles.Select(c => c.Id).ToList();
            foreach (var u in await db.FacProgressUpdates.Where(u => ids.Contains(u.FacCycleId) && u.State == FacUpdateStates.Active).ToListAsync(ct)) u.State = FacUpdateStates.VoidedByImport;
            await db.SaveChangesAsync(ct);
        }
        job.LastDoneOn = job.OpeningLastDoneOn;
        job.StatusChangedUtc = now;
        if (!period)
        {
            var seq = isNew ? 1 : (await db.FacCycles.Where(c => c.FacJobId == job.Id).MaxAsync(c => (int?)c.Sequence, ct) ?? 0) + 1;
            var cycle = new FacCycle
            {
                Id = Guid.CreateVersion7(), FacJobId = job.Id, Sequence = seq, Basis = FacCycleBases.Rolling, DueOn = dueOn, DueBasis = dueOn is null ? FacDueBases.None : FacDueBases.LastDonePlusInterval,
                IntervalMonths = f?.IntervalMonths, IntervalDays = f?.IntervalDays, TargetQuantity = job.Quantity, CompletedQuantity = o.CompletedQuantity,
                WorkState = o.CompletedQuantity > 0 ? FacWorkStates.InProgress : FacWorkStates.Pending, OpenedReason = isNew ? FacOpenedReasons.Import : FacOpenedReasons.ImportRerun, OpenedUtc = now,
            };
            db.FacCycles.Add(cycle);
            if (o.CompletedQuantity > 0)
                db.FacProgressUpdates.Add(new FacProgressUpdate
                {
                    Id = Guid.CreateVersion7(), FacJobId = job.Id, FacCycleId = cycle.Id, Ordinal = await FacWork.NextOrdinalAsync(db, job.Id, ct), Kind = FacUpdateKinds.ImportOpening, Quantity = o.CompletedQuantity, WorkDate = today,
                    Note = $"Opening progress from the facility sheet (row {r.SourceRow}): {o.CompletedQuantity} of {o.TargetQuantity} done.", State = FacUpdateStates.Active, RecordedUtc = now,
                });
        }
        if (o.OnHold != job.IsOnHold || o.HoldReason != job.HoldReason)
        {
            job.IsOnHold = o.OnHold; job.HoldReason = o.HoldReason; job.HeldSinceUtc = o.OnHold ? now : null; job.HeldByProfileId = null;
            db.FacHoldEvents.Add(new FacHoldEvent { Id = Guid.CreateVersion7(), FacJobId = job.Id, Kind = o.OnHold ? "hold" : "release", Reason = o.OnHold ? o.HoldReason : null, ActorProfileId = null, OccurredUtc = now });
        }
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<object> BatchesAsync(CancellationToken ct)
    {
        var batches = await db.FacImportBatches.AsNoTracking().OrderByDescending(b => b.ConfirmedUtc).ToListAsync(ct);
        var ids = batches.Select(b => b.ConfirmedByProfileId).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(u => ids.Contains(u.ProfileId)).ToDictionaryAsync(u => u.ProfileId, u => u.DisplayName, ct);
        return new
        {
            locked = await LockedAsync(ct),
            items = batches.Select(b => new
            {
                id = b.Id, sourceKind = b.SourceKind, sourceSha256 = b.SourceFileSha256, sheetSha256 = b.SheetSha256, previewHash = b.PreviewHash,
                counts = JsonDocument.Parse(b.CountsJson).RootElement.Clone(), confirmedBy = new { profileId = b.ConfirmedByProfileId, displayName = names.GetValueOrDefault(b.ConfirmedByProfileId, "Unknown profile") },
                confirmedUtc = b.ConfirmedUtc,
            }),
        };
    }
}
