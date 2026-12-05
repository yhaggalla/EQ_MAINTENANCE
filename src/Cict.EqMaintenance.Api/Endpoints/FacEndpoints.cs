using System.Text.Json;
using System.Text.RegularExpressions;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Exports;
using Cict.EqMaintenance.Infrastructure.Fac;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>
/// FAC section API (API_CONTRACT s4.22-s4.24, s4.26, s4.27; P08B). Every route has a feature policy; resource rules (creator of a
/// one-time job, author of an update, same business day, dashboard-only readers) are applied in the services. Management and EQ Team
/// hold no FAC write feature, so every unsafe FAC route answers them 403 on the server (FAC11). POST commands need an
/// Idempotency-Key and take the FAC job lock before the idempotency re-check.
/// </summary>
public static partial class FacEndpoints
{
    private const long MultipartAllowance = 1024 * 1024;

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex TokenRegex();

    public static void MapEqFac(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase);

        // ---------------------------------------------------------------- queries (s4.22)
        api.MapGet("/fac/jobs", async (HttpContext ctx, FacQuery s) =>
                await WorkEndpoints.Query(ctx, [.. FilterParams, "limit", "cursor"], async () => await s.ListAsync(Filter(ctx), (await CallerAsync(ctx)).ProfileId, WorkEndpoints.Limit(ctx), WorkEndpoints.Str(ctx, "cursor"), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.FacJobsView));
        api.MapGet("/fac/jobs/{id:guid}", async (Guid id, HttpContext ctx, FacQuery s) =>
                await WorkEndpoints.Query(ctx, [], async () => await s.DetailAsync(id, await CallerAsync(ctx), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacJobsView, EqFeatures.FacDashboardView));
        api.MapGet("/fac/jobs/{id:guid}/cycles", (Guid id, HttpContext ctx, FacQuery s) =>
                WorkEndpoints.Query(ctx, ["limit", "cursor"], () => s.CyclesAsync(id, WorkEndpoints.Limit(ctx), WorkEndpoints.Str(ctx, "cursor"), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.FacJobsView));
        api.MapGet("/fac/lists", (HttpContext ctx, FacQuery s) => WorkEndpoints.Query(ctx, [], () => s.ListsViewAsync(ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacJobsView, EqFeatures.FacDashboardView, EqFeatures.AdminAccess));

        // ---------------------------------------------------------------- master list (s4.23; F2-F6, ACC04)
        api.MapPost("/fac/jobs", (HttpContext ctx, FacWork s) =>
                WorkEndpoints.Command<CreateFacJob>(ctx, "fac.job.create", null, true, null, (a, b, r, c) => s.CreateAsync(a, b, Caller(r), c)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacOneTimeJobsAdd, EqFeatures.FacMasterListManage));
        api.MapPut("/fac/jobs/{id:guid}", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
                WorkEndpoints.Command<EditFacJob>(ctx, "fac.job.edit", id, false, _ => c => s.LockAsync(id, c), (a, b, r, c) => s.EditAsync(a, id, b, Caller(r), c), c => q.SummaryAsync(id, c)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacOneTimeJobsAdd, EqFeatures.FacMasterListManage));
        var master = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.FacMasterListManage));
        master.MapPost("/fac/jobs/{id:guid}/deactivate", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacVersionReason>(ctx, "fac.job.deactivate", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.SetActiveAsync(a, id, b, false, c), c => q.SummaryAsync(id, c)));
        master.MapPost("/fac/jobs/{id:guid}/reactivate", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacVersionReason>(ctx, "fac.job.reactivate", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.SetActiveAsync(a, id, b, true, c), c => q.SummaryAsync(id, c)));

        // ---------------------------------------------------------------- work (fac.work: FAC Team and Admin only)
        var work = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.FacWork));
        work.MapPost("/fac/jobs/{id:guid}/progress", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacProgressBody>(ctx, "fac.progress", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.ProgressAsync(a, id, b, c), c => q.SummaryAsync(id, c)));
        work.MapPost("/fac/jobs/{id:guid}/done-today", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacDoneBody>(ctx, "fac.doneToday", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.DoneAsync(a, id, b, FacUpdateKinds.DoneToday, c), c => q.SummaryAsync(id, c)));
        work.MapPost("/fac/jobs/{id:guid}/done-this-week", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacDoneBody>(ctx, "fac.doneThisWeek", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.DoneAsync(a, id, b, FacUpdateKinds.DoneThisWeek, c), c => q.SummaryAsync(id, c)));
        work.MapPost("/fac/jobs/{id:guid}/hold", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacVersionReason>(ctx, "fac.hold", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.HoldAsync(a, id, b, c), c => q.SummaryAsync(id, c)));
        work.MapPost("/fac/jobs/{id:guid}/release", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacVersionOnly>(ctx, "fac.release", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.ReleaseAsync(a, id, b, c), c => q.SummaryAsync(id, c)));
        work.MapPost("/fac/progress-updates/{id:guid}/undo", (Guid id, HttpContext ctx, FacWork s) =>
            WorkEndpoints.Command<FacUndoBody>(ctx, "fac.undo", id, true, _ => c => s.LockForUpdateAsync(id, c), (a, b, _, c) => s.UndoAsync(a, id, b, c)));
        work.MapPut("/fac/jobs/{id:guid}/display", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
            WorkEndpoints.Command<FacDisplayBody>(ctx, "fac.job.display", id, false, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.DisplayAsync(a, id, b, c), c => q.SummaryAsync(id, c)));
        api.MapPost("/fac/jobs/{id:guid}/job-picture", (Guid id, HttpContext ctx, FacWork s, FacQuery q) =>
                WorkEndpoints.Command<FacJobPictureBody>(ctx, "fac.job.picture", id, true, _ => c => s.LockAsync(id, c), (a, b, _, c) => s.JobPictureAsync(a, id, b, c), c => q.SummaryAsync(id, c)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacWork, EqFeatures.FacMasterListManage));

        // ---------------------------------------------------------------- photos (s4.24, FAC09)
        api.MapPost("/fac/photo-uploads", UploadPhotoAsync)
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacWork, EqFeatures.FacMasterListManage, EqFeatures.FacOneTimeJobsAdd))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(FacPhotos.MaxBytes + MultipartAllowance));
        api.MapGet("/fac/photos/{id:guid}/content", PhotoContentAsync)
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacDashboardView, EqFeatures.FacJobsView));
        api.MapPost("/fac/photos/{id:guid}/remove", (Guid id, HttpContext ctx, FacPhotos s, FacWork w, FacQuery q) =>
                WorkEndpoints.Command<FacPhotoRemoveBody>(ctx, "fac.photo.remove", id, true, _ => c => w.LockForPhotoAsync(id, c), (a, b, r, c) => s.RemoveAsync(a, id, b, Caller(r), q, c)))
            .RequireAuthorization(EqPolicies.AnyFeature(EqFeatures.FacWork, EqFeatures.FacWorkAdmin));

        // ---------------------------------------------------------------- Admin: FAC (s4.26)
        var admin = api.MapGroup("/admin/fac").RequireAuthorization(EqPolicies.Feature(EqFeatures.AdminAccess));
        admin.MapPost("/import/uploads", UploadImportAsync).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(FacImport.MaxUploadBytes + MultipartAllowance));
        admin.MapPost("/import/preview", async (HttpContext ctx, FacImport s) =>
        {
            try
            {
                var body = await AdminEndpoints.ReadBodyAsync<FacImportPreviewBody>(ctx);
                var caller = await CallerAsync(ctx);
                var preview = await s.PreviewAsync(await s.ResolveAsync(body.Source, caller.ProfileId, ctx.RequestAborted), ctx.RequestAborted);
                return Results.Json(FacImport.View(preview), AdminEndpoints.OutJson);
            }
            catch (EqProblemException ex) { return new EqProblemResult(ex); }
        });
        admin.MapPost("/import/confirm", async (HttpContext ctx, FacImport s) =>
        {
            FacImport.Source? source = null;
            return await WorkEndpoints.Command<FacImportConfirmBody>(ctx, "fac.import.confirm", null, true, _ => c => s.LockAsync(c), async (a, b, _, c) =>
            {
                source ??= await s.ResolveAsync(b.Source, a.ProfileId, c);
                return await s.ConfirmAsync(a, source, b, c);
            });
        });
        admin.MapGet("/import/batches", (HttpContext ctx, FacImport s) => WorkEndpoints.Query(ctx, [], () => s.BatchesAsync(ctx.RequestAborted)));
        foreach (var list in new[] { "disciplines", "types", "frequencies" })
        {
            admin.MapGet("/" + list, (HttpContext ctx, FacAdmin s) => WorkEndpoints.Query(ctx, [], () => s.ListsAsync(ctx.RequestAborted)));
            admin.MapPost("/" + list, (HttpContext ctx, FacAdmin s) => WorkEndpoints.Command<FacListItemBody>(ctx, "fac.list.create", null, true, null, (a, b, _, c) => s.CreateListItemAsync(a, list, b, c)));
            admin.MapPut("/" + list + "/{id:guid}", (Guid id, HttpContext ctx, FacAdmin s) => WorkEndpoints.Command<FacListEditBody>(ctx, "fac.list.edit", id, false, null, (a, b, _, c) => s.EditListItemAsync(a, list, id, b, c)));
            admin.MapPost("/" + list + "/{id:guid}/deactivate", (Guid id, HttpContext ctx, FacAdmin s) => WorkEndpoints.Command<FacVersionReason>(ctx, "fac.list.deactivate", id, true, null, (a, b, _, c) => s.SetListItemActiveAsync(a, list, id, b, false, c)));
            admin.MapPost("/" + list + "/{id:guid}/activate", (Guid id, HttpContext ctx, FacAdmin s) => WorkEndpoints.Command<FacVersionReason>(ctx, "fac.list.activate", id, true, null, (a, b, _, c) => s.SetListItemActiveAsync(a, list, id, b, true, c)));
        }
        admin.MapGet("/settings", (HttpContext ctx, FacAdmin s) => WorkEndpoints.Query(ctx, [], () => s.SettingsAsync(ctx.RequestAborted)));
        admin.MapPut("/settings", (HttpContext ctx, FacAdmin s) => WorkEndpoints.Command<FacSettingsBody>(ctx, "fac.settings.edit", null, false, null, (a, b, _, c) => s.EditSettingsAsync(a, b, c)));
        var correct = admin.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.FacWorkAdmin));
        correct.MapPost("/cycles/{cycleId:guid}/corrections", (Guid cycleId, HttpContext ctx, FacAdmin s) =>
            WorkEndpoints.Command<FacCorrectBody>(ctx, "fac.correction", cycleId, true, _ => c => s.LockCycleJobAsync(cycleId, c), (a, b, _, c) => s.CorrectAsync(a, cycleId, b, c)));
        correct.MapPost("/jobs/{jobId:guid}/due-date", (Guid jobId, HttpContext ctx, FacAdmin s, FacQuery q) =>
            WorkEndpoints.Command<FacDueDateBody>(ctx, "fac.job.dueDate", jobId, true, _ => c => FacData.LockJobAsync(ctx.RequestServices.GetRequiredService<Infrastructure.Persistence.EqDbContext>(), jobId, c), (a, b, _, c) => s.DueDateAsync(a, jobId, b, c), c => q.SummaryAsync(jobId, c)));

        // ---------------------------------------------------------------- Excel exports (s4.27; export.excel + the list's view feature)
        api.MapGet("/exports/fac-jobs.xlsx", (HttpContext ctx, ExportService s) =>
                ExportAsync(ctx, [.. FilterParams], a => s.FacJobsAsync(a, Filter(ctx), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.ExportExcel, EqFeatures.FacJobsView));
        string[] jobParams = ["status", "includeCancelled", "equipmentId", "type", "kind", "mainCode", "subCode", "targetLevel", "dateField", "from", "to", "q", "mine", "display", "sort"];
        api.MapGet("/exports/eq-special-jobs.xlsx", (HttpContext ctx, ExportService s) =>
                ExportAsync(ctx, jobParams, a => s.SpecialJobsAsync(a, WorkEndpoints.JobFilterFrom(ctx), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.ExportExcel, EqFeatures.EqJobsView));
        api.MapGet("/exports/spare-parts.xlsx", (HttpContext ctx, ExportService s) =>
                ExportAsync(ctx, ["equipmentId", "type", "flag", "condition", "q", "includeRetired", "groupId", "due", "dueFrom", "dueTo", "dueOverdue"], a => s.SparePartsAsync(a, WorkEndpoints.GuidParam(ctx, "equipmentId"), WorkEndpoints.Str(ctx, "type"),
                    WorkEndpoints.Str(ctx, "flag"), WorkEndpoints.Str(ctx, "condition"), WorkEndpoints.Str(ctx, "q"), WorkEndpoints.Str(ctx, "includeRetired") == "true", ctx.RequestAborted, WorkEndpoints.GuidParam(ctx, "groupId"), DueOf(ctx))))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.ExportExcel, EqFeatures.EqJobsView));
        api.MapGet("/exports/eq-status.xlsx", (HttpContext ctx, ExportService s) =>
                ExportAsync(ctx, ["type", "q"], a => s.StatusAsync(a, WorkEndpoints.Str(ctx, "type"), WorkEndpoints.Str(ctx, "q"), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.ExportExcel, EqFeatures.EqJobsView));
    }

    // ================================================================ helpers
    private static readonly string[] FilterParams = ["view", "status", "flag", "discipline", "type", "mode", "pic", "frequency", "kind", "state", "display", "q", "sort", "due", "dueFrom", "dueTo", "dueOverdue"];

    /// <summary>Repair-U2ag (D-572): the Due filter query values, shared with the spare-part list and both exports.</summary>
    internal static DueFilter? DueOf(HttpContext ctx) =>
        DueFilter.Parse(WorkEndpoints.Str(ctx, "due"), WorkEndpoints.Str(ctx, "dueFrom"), WorkEndpoints.Str(ctx, "dueTo"), WorkEndpoints.Str(ctx, "dueOverdue"));

    private static FacCaller Caller(EqResolution r) =>
        new(r.Profile?.ProfileId ?? throw new EqProblemException(403, "access_not_ready", "Your access to this application is not ready."), r.Features, r.Roles, r.Overrides);

    private static async Task<FacCaller> CallerAsync(HttpContext ctx) =>
        Caller(await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted));

    private static string? Token(HttpContext ctx, string name)
    {
        var v = WorkEndpoints.Str(ctx, name);
        if (v is not null && !TokenRegex().IsMatch(v)) throw EqProblemException.Validation(name, "Letters, digits, '-' and '_' only.");
        return v;
    }

    private static string OneOf(HttpContext ctx, string name, string fallback, params string[] allowed)
    {
        var v = WorkEndpoints.Str(ctx, name) ?? fallback;
        if (!allowed.Contains(v, StringComparer.Ordinal)) throw EqProblemException.Validation(name, string.Join(", ", allowed) + ".");
        return v;
    }

    internal static FacJobFilter Filter(HttpContext ctx)
    {
        var q = WorkEndpoints.Str(ctx, "q");
        if (q is { Length: > 200 }) throw EqProblemException.Validation("q", "At most 200 characters.");
        var mode = Token(ctx, "mode");
        if (mode is not (null or FacModes.InHouse or FacModes.Outsource or "none")) throw EqProblemException.Validation("mode", "inHouse, outsource or none.");
        var kind = Token(ctx, "kind");
        if (kind is not null && !FacKinds.All.Contains(kind)) throw EqProblemException.Validation("kind", "recurring, oneTime or continuous.");
        return new FacJobFilter(
            OneOf(ctx, "view", "all", "all", "mywork"),
            WorkEndpoints.Csv(ctx, "status", FacQuery.Statuses), WorkEndpoints.Csv(ctx, "flag", FacQuery.FlagValues),
            Token(ctx, "discipline"), Token(ctx, "type"), mode, Token(ctx, "pic"), Token(ctx, "frequency"), kind,
            OneOf(ctx, "state", FacJobStates.Active, FacJobStates.Active, FacJobStates.Closed, FacJobStates.Deactivated, "all"),
            OneOf(ctx, "display", "all", "all", "shown", "hidden"), q, OneOf(ctx, "sort", "lane", "lane", "name", "number", "due"), DueOf(ctx));
    }

    private static async Task<IResult> ExportAsync(HttpContext ctx, string[] allowed, Func<ActorContext, Task<ExportFile>> build)
    {
        try
        {
            var unknown = ctx.Request.Query.Keys.FirstOrDefault(k => !allowed.Contains(k, StringComparer.Ordinal));
            if (unknown is not null) throw new EqProblemException(400, "unknown_parameter", $"Unknown query parameter {unknown}.");
            var caller = await CallerAsync(ctx);
            var r = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
            var actor = new ActorContext(caller.ProfileId, r.Profile!.PortalSubjectId, ProblemWriter.CorrelationId(ctx));
            var file = await build(actor);
            ctx.Response.Headers.CacheControl = "no-store";
            ctx.Response.Headers["X-Export-Rows"] = file.Rows.ToString(System.Globalization.CultureInfo.InvariantCulture);
            return Results.File(file.Content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", file.FileName);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    /// <summary>Streams a FAC photo (full or thumbnail) after the per-photo rule; private, no-cache, sha256 ETag, nosniff.</summary>
    private static async Task<IResult> PhotoContentAsync(Guid id, HttpContext ctx, FacPhotos photos)
    {
        try
        {
            var unknown = ctx.Request.Query.Keys.FirstOrDefault(k => k != "size");
            if (unknown is not null) throw new EqProblemException(400, "unknown_parameter", $"Unknown query parameter {unknown}.");
            var size = WorkEndpoints.Str(ctx, "size") ?? "full";
            if (size is not ("full" or "thumb")) throw EqProblemException.Validation("size", "full or thumb.");
            var (doc, stream) = await photos.OpenAsync(id, size == "thumb", await CallerAsync(ctx), ctx.RequestAborted);
            var h = ctx.Response.Headers;
            h.CacheControl = "private, no-cache";
            h["Content-Security-Policy"] = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox";
            var cd = new ContentDispositionHeaderValue("inline");
            cd.SetHttpFileName((size == "thumb" ? "thumb-" : "") + id.ToString("N") + ".jpg");
            h.ContentDisposition = cd.ToString();
            return Results.Stream(stream, doc.ContentType, entityTag: new EntityTagHeaderValue("\"" + doc.Sha256 + "\""));
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    /// <summary>
    /// POST /fac/photo-uploads (multipart: file). The photo is validated (name, extension, declared type, signature, 10 MiB, 50 MP)
    /// and re-encoded before anything is stored; the staged upload is recorded idempotently. A refusal, failure or replay deletes
    /// the written files again. Expired unconsumed uploads are purged afterwards (best effort).
    /// </summary>
    private static async Task<IResult> UploadPhotoAsync(HttpContext ctx, FacPhotos photos, CommandRunner runner)
    {
        StagedPhoto? staged = null;
        var keep = false;
        try
        {
            var (key, boundary) = MultipartStart(ctx, FacPhotos.MaxBytes);
            var caller = await CallerAsync(ctx);
            await foreach (var (name, section, fileName) in Sections(ctx, boundary))
            {
                if (name != "file") throw new EqProblemException(400, "unknown_property", $"Unknown form field {name}.");
                if (staged is not null) throw new EqProblemException(400, "malformed_request", "Send one photo per upload.");
                staged = await photos.StageAsync(section.Body, fileName, section.ContentType, ctx.RequestAborted);
            }
            if (staged is null) throw FileRules.Invalid("Choose a photo to upload.");
            var r = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
            var actor = new ActorContext(caller.ProfileId, r.Profile!.PortalSubjectId, ProblemWriter.CorrelationId(ctx), key);
            var s = staged;
            var canonical = ctx.Request.Path + "\n" + JsonSerializer.Serialize(new { fileName = s.DisplayName, s.FullSha, s.Photo.Width, s.Photo.Height });
            var reply = await runner.RunAsync(actor, "fac.photo.upload", null, canonical, c => photos.RecordStagedAsync(actor, s, c), ctx.RequestAborted);
            if (reply.Replayed) ctx.Response.Headers["Idempotent-Replayed"] = "true";
            else keep = true;
            try { await photos.PurgeExpiredAsync(ctx.RequestAborted); } catch (Exception) { /* purge is best effort and never fails an upload */ }
            return Results.Content(reply.BodyJson, "application/json; charset=utf-8", statusCode: reply.Status);
        }
        catch (EqProblemException ex)
        {
            await DrainAsync(ctx);
            return new EqProblemResult(ex);
        }
        catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return new EqProblemResult(FileRules.TooLarge(FacPhotos.MaxBytes));
        }
        catch (InvalidDataException)
        {
            return new EqProblemResult(new EqProblemException(400, "malformed_request", "The multipart body could not be read."));
        }
        finally
        {
            if (staged is not null && !keep) await photos.DiscardAsync(staged.FullKey, staged.ThumbKey);
        }
    }

    /// <summary>POST /admin/fac/import/uploads (multipart: file, JSON at most 2 MiB): an Admin-uploaded job list in the same schema (D-117).</summary>
    private static async Task<IResult> UploadImportAsync(HttpContext ctx, FacImport import, CommandRunner runner, IFileStore store)
    {
        string? written = null;
        var keep = false;
        try
        {
            var (key, boundary) = MultipartStart(ctx, FacImport.MaxUploadBytes);
            var caller = await CallerAsync(ctx);
            byte[]? bytes = null;
            string? displayName = null;
            await foreach (var (name, section, fileName) in Sections(ctx, boundary))
            {
                if (name != "file" || bytes is not null) throw new EqProblemException(400, "unknown_property", $"Unknown or repeated form field {name}.");
                displayName = FileRules.DisplayName(fileName);
                if (!displayName.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) throw new EqProblemException(415, "unsupported_media_type", "Only .json files are accepted.");
                using var m = new MemoryStream();
                await using (var limited = new LimitedHashingStream([], section.Body, FacImport.MaxUploadBytes))
                {
                    try { await limited.CopyToAsync(m, ctx.RequestAborted); }
                    catch (FileTooLargeException) { throw FileRules.TooLarge(FacImport.MaxUploadBytes); }
                }
                bytes = m.ToArray();
            }
            if (bytes is null) throw FileRules.Invalid("Choose a file to upload.");
            var (id, storageKey, sha) = await import.StageJsonAsync(bytes, ctx.RequestAborted);
            written = storageKey;
            var r = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
            var actor = new ActorContext(caller.ProfileId, r.Profile!.PortalSubjectId, ProblemWriter.CorrelationId(ctx), key);
            var canonical = ctx.Request.Path + "\n" + sha;
            var reply = await runner.RunAsync(actor, "fac.import.upload", null, canonical, c => import.RecordUploadAsync(actor, id, storageKey, sha, bytes.Length, displayName!, c), ctx.RequestAborted);
            if (reply.Replayed) ctx.Response.Headers["Idempotent-Replayed"] = "true";
            else keep = true;
            return Results.Content(reply.BodyJson, "application/json; charset=utf-8", statusCode: reply.Status);
        }
        catch (EqProblemException ex)
        {
            await DrainAsync(ctx);
            return new EqProblemResult(ex);
        }
        catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return new EqProblemResult(FileRules.TooLarge(FacImport.MaxUploadBytes));
        }
        catch (InvalidDataException)
        {
            return new EqProblemResult(new EqProblemException(400, "malformed_request", "The multipart body could not be read."));
        }
        finally
        {
            if (written is not null && !keep) try { await store.DeleteAsync(written, CancellationToken.None); } catch (Exception) { /* best effort */ }
        }
    }

    private static (string Key, string Boundary) MultipartStart(HttpContext ctx, long maxBytes)
    {
        var key = ctx.Request.Headers["Idempotency-Key"].ToString();
        if (!Guid.TryParse(key, out _)) throw new EqProblemException(400, "idempotency_key_required", "Header Idempotency-Key with a UUID is required.");
        if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var media) || !media.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase))
            throw new EqProblemException(415, "unsupported_media_type", "Upload the file as multipart/form-data.");
        var boundary = HeaderUtilities.RemoveQuotes(media.Boundary).Value;
        if (string.IsNullOrWhiteSpace(boundary) || boundary.Length > 200) throw new EqProblemException(400, "malformed_request", "The multipart boundary is missing.");
        if (ctx.Request.ContentLength is { } len && len > maxBytes + MultipartAllowance) throw FileRules.TooLarge(maxBytes);
        return (key, boundary);
    }

    private static async IAsyncEnumerable<(string Name, MultipartSection Section, string? FileName)> Sections(HttpContext ctx, string boundary)
    {
        var reader = new MultipartReader(boundary, ctx.Request.Body) { HeadersLengthLimit = 16 * 1024, HeadersCountLimit = 16 };
        MultipartSection? section;
        while ((section = await reader.ReadNextSectionAsync(ctx.RequestAborted)) is not null)
        {
            if (!ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var cd) || !cd.DispositionType.Equals("form-data"))
                throw new EqProblemException(400, "malformed_request", "Every part needs a form-data content disposition.");
            var name = HeaderUtilities.RemoveQuotes(cd.Name).Value ?? "";
            var fileName = cd.FileNameStar.HasValue ? cd.FileNameStar.Value : HeaderUtilities.RemoveQuotes(cd.FileName).Value;
            yield return (name, section, fileName);
        }
    }

    private static async Task DrainAsync(HttpContext ctx)
    {
        try { await ctx.Request.Body.CopyToAsync(Stream.Null, ctx.RequestAborted); }
        catch (Exception ex) when (ex is IOException or BadHttpRequestException or OperationCanceledException or InvalidDataException) { /* the connection ends instead */ }
    }
}
