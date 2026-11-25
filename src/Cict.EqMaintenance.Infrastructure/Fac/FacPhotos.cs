using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Files;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Fac;

/// <summary>A validated, re-encoded photo written to protected storage, not yet recorded.</summary>
public sealed record StagedPhoto(Guid UploadId, string DisplayName, string FullKey, string ThumbKey, ProcessedPhoto Photo, string FullSha, string ThumbSha);

/// <summary>
/// FAC photos (DATA_CONTRACT s17.8, API_CONTRACT s4.24, FAC09). Uploads are validated by name, extension, declared type and
/// signature, limited to 10 MiB while reading, checked against the 50-megapixel cap from the header and re-encoded before anything
/// is stored; the original bytes are never written. Staged uploads belong to their uploader for 24 hours. Every content read goes
/// through the feature policy and the per-photo rule below.
/// </summary>
public sealed class FacPhotos(EqDbContext db, IClock clock, IFileStore store, IFacImageProcessor images)
{
    public const long MaxBytes = 10L * 1024 * 1024;
    public static readonly TimeSpan StagingLifetime = TimeSpan.FromHours(24);
    public static readonly UploadRules Rules = new([UploadRules.Jpeg, UploadRules.Png], MaxBytes);

    public static string FullKey(Guid id, DateTime utc) => $"fac-photos/{utc:yyyy}/{id:N}/full.jpg";
    public static string ThumbKey(Guid id, DateTime utc) => $"fac-photos/{utc:yyyy}/{id:N}/thumb.jpg";

    /// <summary>Reads, validates and re-encodes one upload, then writes the full image and the thumbnail to protected storage.</summary>
    public async Task<StagedPhoto> StageAsync(Stream body, string? fileName, string? declaredType, CancellationToken ct)
    {
        var name = FileRules.DisplayName(fileName);
        var type = FileRules.TypeForName(Rules, name);
        FileRules.CheckDeclared(type, declaredType);
        var head = new byte[Rules.SignatureLength];
        var got = 0;
        while (got < head.Length)
        {
            var n = await body.ReadAsync(head.AsMemory(got), ct);
            if (n == 0) break;
            got += n;
        }
        if (got == 0) throw FileRules.Invalid("The file is empty.");
        if (!FileRules.SignatureMatches(type, head.AsSpan(0, got)))
            throw new EqProblemException(415, "unsupported_media_type", "The file content is not a valid " + type.Extensions[0].TrimStart('.').ToUpperInvariant() + " file.");
        byte[] original;
        await using (var limited = new LimitedHashingStream(head[..got], body, MaxBytes))
        {
            using var buffer = new MemoryStream();
            try { await limited.CopyToAsync(buffer, ct); }
            catch (FileTooLargeException) { throw FileRules.TooLarge(MaxBytes); }
            original = buffer.ToArray();
        }
        var photo = images.Process(original);
        var id = Guid.CreateVersion7();
        var now = clock.UtcNow;
        var fullKey = FullKey(id, now);
        var thumbKey = ThumbKey(id, now);
        try
        {
            using (var full = new MemoryStream(photo.Full, false)) await store.WriteAsync(fullKey, full, ct);
            using (var thumb = new MemoryStream(photo.Thumb, false)) await store.WriteAsync(thumbKey, thumb, ct);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException)
        {
            await DiscardAsync(fullKey, thumbKey);
            throw new EqProblemException(503, "storage_unavailable", "The protected file store is not available. Try again later.");
        }
        return new StagedPhoto(id, name, fullKey, thumbKey, photo, Hashing.Sha256Hex(photo.Full), Hashing.Sha256Hex(photo.Thumb));
    }

    public async Task DiscardAsync(params string[] keys)
    {
        foreach (var k in keys)
            try { await store.DeleteAsync(k, CancellationToken.None); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException) { /* best effort */ }
    }

    /// <summary>Records the staged upload (inside the command transaction).</summary>
    public async Task<CommandOutcome> RecordStagedAsync(ActorContext actor, StagedPhoto s, CancellationToken ct)
    {
        var now = clock.UtcNow;
        db.FacUploads.Add(new FacUpload
        {
            Id = s.UploadId, Purpose = FacUploadPurposes.Photo, UploaderProfileId = actor.ProfileId, StorageKey = s.FullKey, ThumbStorageKey = s.ThumbKey,
            Sha256 = s.FullSha, ThumbSha256 = s.ThumbSha, ContentType = "image/jpeg", Bytes = s.Photo.Full.Length, ThumbBytes = s.Photo.Thumb.Length,
            Width = s.Photo.Width, Height = s.Photo.Height, OriginalFileName = s.DisplayName, CreatedUtc = now, ExpiresUtc = now + StagingLifetime,
        });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, new { uploadId = s.UploadId, expiresUtc = now + StagingLifetime, width = s.Photo.Width, height = s.Photo.Height, bytes = s.Photo.Full.Length, thumbBytes = s.Photo.Thumb.Length });
    }

    /// <summary>
    /// Purges expired, unconsumed staged uploads (rows and files). Staging is never business data (DATA s17.8 listed exception to the
    /// no-hard-delete rule). Best effort, bounded per call.
    /// </summary>
    public async Task PurgeExpiredAsync(CancellationToken ct)
    {
        var now = clock.UtcNow;
        var expired = await db.FacUploads.Where(u => u.ConsumedUtc == null && u.ExpiresUtc < now).OrderBy(u => u.ExpiresUtc).Take(25).ToListAsync(ct);
        if (expired.Count == 0) return;
        db.FacUploads.RemoveRange(expired);
        await db.SaveChangesAsync(ct);
        foreach (var u in expired) await DiscardAsync([u.StorageKey, .. u.ThumbStorageKey is { } t ? new[] { t } : []]);
    }

    /// <summary>
    /// Consumes staged photo uploads of the actor into FacPhoto rows with their protected Documents (422 too_many_photos above five,
    /// 422 upload_invalid for an unknown, foreign, expired or consumed upload). The photo id is the upload id.
    /// </summary>
    public async Task<List<FacPhoto>> ConsumeAsync(ActorContext actor, Guid jobId, string purpose, Guid? updateId, IReadOnlyList<Guid> uploadIds, CancellationToken ct)
    {
        if (uploadIds.Count > FacRules.MaxPhotosPerUpdate) throw EqProblemException.Unprocessable("too_many_photos", "At most five photos can be added to one update.");
        if (uploadIds.Distinct().Count() != uploadIds.Count) throw Invalid("The same photo was listed twice.");
        var now = clock.UtcNow;
        var uploads = await db.FacUploads.Where(u => uploadIds.Contains(u.Id)).ToListAsync(ct);
        var result = new List<FacPhoto>();
        foreach (var id in uploadIds)
        {
            var u = uploads.SingleOrDefault(x => x.Id == id);
            if (u is null || u.Purpose != FacUploadPurposes.Photo || u.UploaderProfileId != actor.ProfileId) throw Invalid("The photo upload was not found.");
            if (u.ConsumedUtc is not null) throw Invalid("The photo upload was already used.");
            if (u.ExpiresUtc <= now) throw Invalid("The photo upload has expired. Add the photo again.");
            u.ConsumedUtc = now;
            var fullDoc = new Document
            {
                Id = Guid.CreateVersion7(), Kind = DocumentKinds.FacPhoto, OriginalFileName = u.OriginalFileName, StorageKey = u.StorageKey, ContentType = "image/jpeg",
                ByteLength = u.Bytes, Sha256 = u.Sha256, State = DocumentStates.Active, UploadedByProfileId = actor.ProfileId, CreatedUtc = now,
            };
            var thumbDoc = new Document
            {
                Id = Guid.CreateVersion7(), Kind = DocumentKinds.FacPhotoThumbnail, OriginalFileName = "thumb-" + u.OriginalFileName, StorageKey = u.ThumbStorageKey!, ContentType = "image/jpeg",
                ByteLength = u.ThumbBytes ?? 0, Sha256 = u.ThumbSha256!, State = DocumentStates.Active, UploadedByProfileId = actor.ProfileId, CreatedUtc = now,
            };
            db.Documents.AddRange(fullDoc, thumbDoc);
            var photo = new FacPhoto
            {
                Id = u.Id, FacJobId = jobId, Purpose = purpose, FacProgressUpdateId = updateId, DocumentId = fullDoc.Id, ThumbnailDocumentId = thumbDoc.Id,
                Width = u.Width ?? 0, Height = u.Height ?? 0, Bytes = u.Bytes, UploadedByProfileId = actor.ProfileId, UploadedUtc = now, State = FacPhotoStates.Active,
            };
            db.FacPhotos.Add(photo);
            result.Add(photo);
        }
        return result;
    }

    private static EqProblemException Invalid(string message) =>
        new(422, "upload_invalid", message) { Errors = new Dictionary<string, string[]> { ["photoUploadIds"] = [message] } };

    /// <summary>
    /// Opens one photo for a caller (s14.4 files rule): fac.jobs.view reads any active photo; fac.dashboard.view alone reads only
    /// photos of active jobs shown on the dashboard; removed photos need fac.work.admin. Anything else is 404 (no existence leak).
    /// </summary>
    public async Task<(Document Doc, Stream Content)> OpenAsync(Guid photoId, bool thumb, FacCaller caller, CancellationToken ct)
    {
        var p = await db.FacPhotos.AsNoTracking().SingleOrDefaultAsync(x => x.Id == photoId, ct) ?? throw EqProblemException.NotFound("The photo was not found.");
        var job = await db.FacJobs.AsNoTracking().SingleAsync(j => j.Id == p.FacJobId, ct);
        var allowed = p.State == FacPhotoStates.Removed
            ? caller.Has(EqFeatures.FacWorkAdmin)
            : caller.Has(EqFeatures.FacJobsView) || (caller.Has(EqFeatures.FacDashboardView) && job.State == FacJobStates.Active && job.ShowOnDashboard);
        if (!allowed) throw EqProblemException.NotFound("The photo was not found.");
        var docId = thumb ? p.ThumbnailDocumentId : p.DocumentId;
        var doc = await db.Documents.AsNoTracking().SingleAsync(d => d.Id == docId, ct);
        Stream? s;
        try { s = await store.OpenReadAsync(doc.StorageKey, ct); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or FileStoreException)
        {
            throw new EqProblemException(503, "storage_unavailable", "The protected file store is not available. Try again later.");
        }
        return (doc, s ?? throw new EqProblemException(404, "file_unavailable", "The photo file is not available."));
    }

    /// <summary>Remove a photo: its uploader on the same business day (fac.work), or Admin with a reason (fac.work.admin). Content is kept.</summary>
    public async Task<CommandOutcome> RemoveAsync(ActorContext actor, Guid photoId, FacPhotoRemoveBody body, FacCaller caller, FacQuery query, CancellationToken ct, DateTime? requestedUtc = null)
    {
        var p = await db.FacPhotos.SingleOrDefaultAsync(x => x.Id == photoId, ct) ?? throw EqProblemException.NotFound("The photo was not found.");
        if (p.State == FacPhotoStates.Removed) throw EqProblemException.Conflict("photo_removed", "This photo was already removed.");
        var now = clock.UtcNow;
        var today = BusinessDate.Of(requestedUtc ?? now);
        var admin = caller.Has(EqFeatures.FacWorkAdmin);
        var own = caller.Has(EqFeatures.FacWork) && p.UploadedByProfileId == actor.ProfileId;
        string reason;
        if (own && BusinessDate.Of(p.UploadedUtc) == today) reason = FacData.Clean(body.Reason, Domain.Common.Rules.ReasonMax, "reason") ?? "Removed by the uploader on the same day";
        else if (admin) reason = WorkText.Reason(body.Reason);
        else if (own) throw EqProblemException.Conflict("undo_window_passed", "Your own photo can be removed only on the day it was added. Ask the Admin.");
        else throw new EqProblemException(403, "not_update_author", "Only the uploader (on the same day) or an Admin can remove this photo.");
        var before = p.State;
        p.State = FacPhotoStates.Removed;
        p.RemovedByProfileId = actor.ProfileId;
        p.RemovedUtc = now;
        p.RemovedReason = reason;
        foreach (var d in await db.Documents.Where(d => d.Id == p.DocumentId || d.Id == p.ThumbnailDocumentId).ToListAsync(ct)) d.State = DocumentStates.Removed;
        var job = await db.FacJobs.SingleAsync(j => j.Id == p.FacJobId, ct);
        if (job.JobPictureId == p.Id) job.JobPictureId = null;
        job.UpdatedUtc = now;
        FacData.Audit(db, actor, now, "fac.photo.remove", job.Id, reason, new { photoId, state = before, p.Purpose }, new { photoId, state = FacPhotoStates.Removed });
        await db.SaveChangesAsync(ct);
        await FacData.TouchAsync(db, ct);
        return new CommandOutcome(200, new { photoId, state = p.State, removedUtc = now, reason, job = await query.SummaryAsync(job.Id, ct) });
    }
}
