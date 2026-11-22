using System.Text;
using System.Text.Json;
using Cict.EqMaintenance.Api.Http;
using Cict.EqMaintenance.Api.Options;
using Cict.EqMaintenance.Api.Security;
using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;

namespace Cict.EqMaintenance.Api.Endpoints;

/// <summary>
/// Protected documents (API_CONTRACT s4.9; FILE01-FILE05). Nothing here is served from a static root: every byte goes through the
/// feature policy, then a per-kind check (technical files eq.fleet.view, work evidence eq.jobs.view, removed evidence Admin only).
/// No endpoint accepts a path or URL to fetch. Uploads are multipart, streamed to a server-generated key with a hard size limit,
/// validated by name, extension, declared type and signature before they are written, and recorded idempotently.
/// </summary>
public static class FileEndpoints
{
    private const int FieldLimit = 4000;
    /// <summary>Request bytes allowed beyond the file limit for multipart framing and the small text fields.</summary>
    private const long MultipartAllowance = 2 * 1024 * 1024;

    public static void MapEqFiles(this IEndpointRouteBuilder app)
    {
        var api = app.MapGroup(EqPaths.ApiBase);
        var maxEvidence = app.ServiceProvider.GetRequiredService<IOptions<EqStorageOptions>>().Value.MaxEvidenceBytes;

        // ---- job evidence
        api.MapPost("/jobs/{id:guid}/attachments", UploadAsync).RequireAuthorization(EqPolicies.Feature(EqFeatures.EqWork))
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(maxEvidence + MultipartAllowance));
        api.MapGet("/jobs/{id:guid}/attachments", (Guid id, HttpContext ctx, EvidenceWork s) => WorkEndpoints.Query(ctx, [], () => s.ListAsync(id, ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.EqJobsView));
        api.MapPost("/jobs/{id:guid}/attachments/{attachmentId:guid}/remove", (Guid id, Guid attachmentId, HttpContext ctx, EvidenceWork s) =>
                WorkEndpoints.Command<AttachmentRemove>(ctx, "attachment.remove", attachmentId, true, _ => c => s.LockAsync(id, c),
                    (a, b, r, c) => s.RemoveAsync(a, id, attachmentId, b, r.Features.Contains(EqFeatures.EqWorkAdmin), c)))
            .RequireAuthorization(EqPolicies.Feature(EqFeatures.EqWork));

        // ---- documents (metadata and content); FAC photo kinds are never served here (s4.24)
        string[] readers = [EqFeatures.EqFleetView, EqFeatures.EqJobsView];
        api.MapGet("/documents/{id:guid}", async (Guid id, HttpContext ctx, DocumentRead s) =>
                await WorkEndpoints.Query(ctx, [], async () => await s.MetadataAsync(id, await AccessAsync(ctx), ctx.RequestAborted)))
            .RequireAuthorization(EqPolicies.AnyFeature(readers));
        api.MapGet("/documents/{id:guid}/content", ContentAsync).RequireAuthorization(EqPolicies.AnyFeature(readers));

        // ---- technical drawings for a model family / an equipment item (eq.fleet.view)
        var fleet = api.MapGroup("").RequireAuthorization(EqPolicies.Feature(EqFeatures.EqFleetView));
        fleet.MapGet("/equipment-models/{id:guid}/documents", (Guid id, HttpContext ctx, DocumentRead s) => WorkEndpoints.Query(ctx, [], () => s.ModelDocumentsAsync(id, ctx.RequestAborted)));
        fleet.MapGet("/equipment/{id:guid}/documents", (Guid id, HttpContext ctx, DocumentRead s) =>
            WorkEndpoints.Query(ctx, ["positionId"], () => s.EquipmentDocumentsAsync(id, WorkEndpoints.GuidParam(ctx, "positionId"), ctx.RequestAborted)));
    }

    private static async Task<DocumentAccess> AccessAsync(HttpContext ctx)
    {
        var r = await ctx.RequestServices.GetRequiredService<EqRequestContext>().ResolveAsync(ctx.User, ctx.RequestAborted);
        return new DocumentAccess(r.Features.Contains(EqFeatures.EqFleetView), r.Features.Contains(EqFeatures.EqJobsView), r.Features.Contains(EqFeatures.EqWorkAdmin));
    }

    /// <summary>
    /// Streams one document with range support (PDF viewers), a strong sha256 ETag, private no-store caching, nosniff and a sanitized
    /// RFC 6266 file name. PDF and images open inline unless an attachment is requested; anything else is always an attachment.
    /// </summary>
    private static async Task<IResult> ContentAsync(Guid id, HttpContext ctx, DocumentRead read)
    {
        try
        {
            var unknown = ctx.Request.Query.Keys.FirstOrDefault(k => k != "disposition");
            if (unknown is not null) throw new EqProblemException(400, "unknown_parameter", $"Unknown query parameter {unknown}.");
            var requested = ctx.Request.Query["disposition"].ToString();
            if (requested is not ("" or "inline" or "attachment")) throw EqProblemException.Validation("disposition", "inline or attachment.");
            var (doc, stream) = await read.OpenAsync(id, await AccessAsync(ctx), ctx.RequestAborted);
            var inline = requested != "attachment" && DocumentRead.IsInline(doc.ContentType);
            var cd = new ContentDispositionHeaderValue(inline ? "inline" : "attachment");
            cd.SetHttpFileName(doc.OriginalFileName);
            var h = ctx.Response.Headers;
            h.ContentDisposition = cd.ToString();
            h.CacheControl = "private, no-store";
            // Images cannot run script; the PDF viewer needs its own frame. Neither may be framed by another origin.
            h["Content-Security-Policy"] = doc.ContentType == "application/pdf" ? "frame-ancestors 'self'" : "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox";
            return Results.Stream(stream, doc.ContentType, entityTag: new EntityTagHeaderValue("\"" + doc.Sha256 + "\""), enableRangeProcessing: true);
        }
        catch (EqProblemException ex) { return new EqProblemResult(ex); }
    }

    /// <summary>
    /// POST /jobs/{id}/attachments (multipart: file, caption?, replacementLineId?). Order: Idempotency-Key and media type, a cheap job
    /// check, then the file is validated and streamed to protected storage; the Document and JobAttachment are recorded under the
    /// job lock in one transaction with the idempotency record. A refusal, failure or replay deletes the stored bytes again.
    /// </summary>
    private static async Task<IResult> UploadAsync(Guid id, HttpContext ctx, EvidenceWork evidence, ProtectedFiles files, IOptions<EqStorageOptions> options, IClock clock, EqRequestContext eq, CommandRunner runner)
    {
        StoredFile? stored = null;
        var keep = false;
        var drain = true;
        try
        {
            var key = ctx.Request.Headers["Idempotency-Key"].ToString();
            if (!Guid.TryParse(key, out _)) throw new EqProblemException(400, "idempotency_key_required", "Header Idempotency-Key with a UUID is required.");
            if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var media) || !media.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase))
                throw new EqProblemException(415, "unsupported_media_type", "Upload the file as multipart/form-data.");
            var boundary = HeaderUtilities.RemoveQuotes(media.Boundary).Value;
            if (string.IsNullOrWhiteSpace(boundary) || boundary.Length > 200) throw new EqProblemException(400, "malformed_request", "The multipart boundary is missing.");
            var rules = UploadRules.Evidence(options.Value.MaxEvidenceBytes);
            // Beyond the endpoint's hard request limit the body is not read at all (the connection may end); below it, a too-large
            // file is detected while streaming and the client gets the 413 problem after the body is drained.
            if (ctx.Request.ContentLength is { } len && len > rules.MaxBytes + MultipartAllowance) { drain = false; throw FileRules.TooLarge(rules.MaxBytes); }
            var resolution = await eq.ResolveAsync(ctx.User, ctx.RequestAborted);
            var profile = resolution.Profile ?? throw new EqProblemException(403, "access_not_ready", "Your access to this application is not ready.");
            await evidence.PrecheckAsync(id, ctx.RequestAborted);

            string? caption = null, lineText = null;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var documentId = Guid.CreateVersion7();
            var reader = new MultipartReader(boundary, ctx.Request.Body) { HeadersLengthLimit = 16 * 1024, HeadersCountLimit = 16 };
            MultipartSection? section;
            while ((section = await reader.ReadNextSectionAsync(ctx.RequestAborted)) is not null)
            {
                if (!ContentDispositionHeaderValue.TryParse(section.ContentDisposition, out var cd) || !cd.DispositionType.Equals("form-data"))
                    throw new EqProblemException(400, "malformed_request", "Every part needs a form-data content disposition.");
                var name = HeaderUtilities.RemoveQuotes(cd.Name).Value ?? "";
                if (!seen.Add(name)) throw new EqProblemException(400, "malformed_request", $"Part {name} was sent twice.");
                switch (name)
                {
                    case "file":
                        var fileName = cd.FileNameStar.HasValue ? cd.FileNameStar.Value : HeaderUtilities.RemoveQuotes(cd.FileName).Value;
                        stored = await files.StoreUploadAsync(section.Body, fileName, section.ContentType, rules, ProtectedFiles.EvidenceKey(documentId, clock.UtcNow), ctx.RequestAborted);
                        break;
                    case "caption": caption = await FieldAsync(section, ctx.RequestAborted); break;
                    case "replacementLineId": lineText = await FieldAsync(section, ctx.RequestAborted); break;
                    default: throw new EqProblemException(400, "unknown_property", $"Unknown form field {name}.");
                }
            }
            if (stored is null) throw FileRules.Invalid("Choose a file to upload.");
            Guid? lineId = string.IsNullOrWhiteSpace(lineText) ? null : Guid.TryParse(lineText, out var g) ? g : throw EqProblemException.Validation("replacementLineId", "Not a valid id.");

            var actor = new ActorContext(profile.ProfileId, profile.PortalSubjectId, ProblemWriter.CorrelationId(ctx), key);
            // The request identity is the content, not the transport: the same file and fields with the same key replay.
            var canonical = ctx.Request.Path + "\n" + JsonSerializer.Serialize(new { caption, replacementLineId = lineId, fileName = stored.DisplayName, stored.Sha256, stored.ByteLength, stored.ContentType });
            var file = stored;
            var reply = await runner.RunAsync(actor, "attachment.add", id.ToString(), canonical, c => evidence.AddAsync(actor, id, documentId, file, caption, lineId, c), ctx.RequestAborted, true, c => evidence.LockAsync(id, c));
            if (reply.Replayed) ctx.Response.Headers["Idempotent-Replayed"] = "true";
            else keep = true;
            return Results.Content(reply.BodyJson, "application/json; charset=utf-8", statusCode: reply.Status);
        }
        catch (EqProblemException ex)
        {
            // A refusal found while the client is still sending (size limit, signature, name): read the rest of the body, which the
            // endpoint's request size limit bounds, so the client receives the problem instead of a reset connection.
            if (drain) await DrainAsync(ctx);
            return new EqProblemResult(ex);
        }
        catch (BadHttpRequestException ex) when (ex.StatusCode == StatusCodes.Status413PayloadTooLarge)
        {
            return new EqProblemResult(FileRules.TooLarge(options.Value.MaxEvidenceBytes));
        }
        catch (InvalidDataException)
        {
            return new EqProblemResult(new EqProblemException(400, "malformed_request", "The multipart body could not be read."));
        }
        finally
        {
            if (stored is not null && !keep) await files.DiscardAsync(stored.StorageKey);
        }
    }

    private static async Task DrainAsync(HttpContext ctx)
    {
        try { await ctx.Request.Body.CopyToAsync(Stream.Null, ctx.RequestAborted); }
        catch (Exception ex) when (ex is IOException or BadHttpRequestException or OperationCanceledException or InvalidDataException) { /* the connection ends instead */ }
    }

    private static async Task<string> FieldAsync(MultipartSection section, CancellationToken ct)
    {
        using var reader = new StreamReader(section.Body, Encoding.UTF8, detectEncodingFromByteOrderMarks: false, bufferSize: 1024, leaveOpen: true);
        var buffer = new char[FieldLimit + 1];
        var n = await reader.ReadBlockAsync(buffer.AsMemory(), ct);
        if (n > FieldLimit) throw EqProblemException.Validation("caption", "The field is too long.");
        return new string(buffer, 0, n);
    }
}
