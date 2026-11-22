using Cict.EqMaintenance.Application.Abstractions;
using Cict.EqMaintenance.Domain.Common;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Domain.Work;
using Cict.EqMaintenance.Infrastructure.Admin;
using Cict.EqMaintenance.Infrastructure.Persistence;
using Cict.EqMaintenance.Infrastructure.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Files;

public sealed record AttachmentRemove(string? Reason);

/// <summary>
/// EQ special-job work evidence (API_CONTRACT s4.9, DATA s3.6 JobAttachment, FILE02, FILE03). Upload needs eq.work (EQ Team, Admin)
/// and a job that is not cancelled; reads need eq.jobs.view (Management reads and downloads but never uploads or edits metadata).
/// Removal marks the attachment removed and keeps the content: the uploader while the job is uncompleted, or Admin (eq.work.admin).
/// </summary>
public sealed class EvidenceWork(EqDbContext db, IClock clock)
{
    /// <summary>Fast refusal before any byte is stored (the command re-checks under the job lock).</summary>
    public async Task PrecheckAsync(Guid jobId, CancellationToken ct)
    {
        var job = await db.Jobs.AsNoTracking().SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The special job was not found.");
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "Evidence cannot be attached to a cancelled job.");
    }

    public Task LockAsync(Guid jobId, CancellationToken ct) => Locks.JobAsync(db, jobId, ct);

    public async Task<CommandOutcome> AddAsync(ActorContext actor, Guid jobId, Guid documentId, StoredFile file, string? caption, Guid? replacementLineId, CancellationToken ct)
    {
        var job = await db.Jobs.SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The special job was not found.");
        if (job.IsCancelled) throw EqProblemException.Conflict("job_cancelled", "Evidence cannot be attached to a cancelled job.");
        var cleanCaption = Rules.CleanText(caption, 500, out var captionError);
        if (captionError is not null) throw EqProblemException.Validation("caption", captionError);
        if (replacementLineId is { } lid)
        {
            // A replacement line of another job (or a guessed id) is refused: evidence never attaches across jobs.
            var line = await db.ReplacementLines.AsNoTracking().SingleOrDefaultAsync(l => l.Id == lid, ct);
            if (line is null || line.JobId != jobId) throw EqProblemException.Unprocessable("target_not_in_equipment", "The replacement line does not belong to this job.");
        }
        var now = clock.UtcNow;
        var document = new Document
        {
            Id = documentId, Kind = DocumentKinds.WorkEvidence, OriginalFileName = file.DisplayName, StorageKey = file.StorageKey, ContentType = file.ContentType,
            ByteLength = file.ByteLength, Sha256 = file.Sha256, Title = cleanCaption, State = DocumentStates.Active, UploadedByProfileId = actor.ProfileId, CreatedUtc = now,
        };
        var attachment = new JobAttachment
        {
            Id = Guid.CreateVersion7(), JobId = jobId, DocumentId = documentId, ReplacementLineId = replacementLineId, Caption = cleanCaption,
            UploadedByProfileId = actor.ProfileId, UploadedUtc = now, State = AttachmentStates.Active,
        };
        db.Documents.Add(document);
        db.JobAttachments.Add(attachment);
        job.UpdatedUtc = now;
        AuditLog.Add(db, actor, now, "attachment.add", "JobAttachment", attachment.Id.ToString(), job.EquipmentId,
            after: new { jobId, job.Number, documentId, file.DisplayName, file.ContentType, file.ByteLength, file.Sha256, replacementLineId, caption = cleanCaption });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(201, (await ViewsAsync([attachment], ct)).Single());
    }

    public async Task<CommandOutcome> RemoveAsync(ActorContext actor, Guid jobId, Guid attachmentId, AttachmentRemove body, bool isAdmin, CancellationToken ct)
    {
        var job = await db.Jobs.SingleOrDefaultAsync(j => j.Id == jobId, ct) ?? throw EqProblemException.NotFound("The special job was not found.");
        var a = await db.JobAttachments.SingleOrDefaultAsync(x => x.Id == attachmentId && x.JobId == jobId, ct)
            ?? throw EqProblemException.NotFound("The attachment was not found on this job.");
        var reason = WorkText.Reason(body.Reason);
        if (a.State == AttachmentStates.Removed) throw EqProblemException.Conflict("attachment_removed", "This attachment was already removed.");
        if (!isAdmin)
        {
            if (a.UploadedByProfileId != actor.ProfileId) throw new EqProblemException(403, "not_attachment_uploader", "Only the uploader or an Admin can remove this attachment.");
            if (job.WorkStatus == WorkStatuses.Completed) throw EqProblemException.Conflict("job_completed", "Evidence of a completed job can only be removed by an Admin.");
        }
        var now = clock.UtcNow;
        a.State = AttachmentStates.Removed;
        a.RemovedByProfileId = actor.ProfileId;
        a.RemovedUtc = now;
        a.RemovedReason = reason;
        var doc = await db.Documents.SingleAsync(d => d.Id == a.DocumentId, ct);
        doc.State = DocumentStates.Removed; // content retained (DATA s11)
        job.UpdatedUtc = now;
        AuditLog.Add(db, actor, now, "attachment.remove", "JobAttachment", a.Id.ToString(), job.EquipmentId, reason,
            before: new { state = AttachmentStates.Active }, after: new { state = AttachmentStates.Removed, documentId = a.DocumentId });
        await db.SaveChangesAsync(ct);
        return new CommandOutcome(200, (await ViewsAsync([a], ct)).Single());
    }

    public async Task<object> ListAsync(Guid jobId, CancellationToken ct)
    {
        if (!await db.Jobs.AnyAsync(j => j.Id == jobId, ct)) throw EqProblemException.NotFound("The special job was not found.");
        var items = await db.JobAttachments.AsNoTracking().Where(a => a.JobId == jobId).OrderBy(a => a.UploadedUtc).ThenBy(a => a.Id).ToListAsync(ct);
        return new { jobId, items = await ViewsAsync(items, ct) };
    }

    /// <summary>Attachment metadata (no storage key or path). Removed items stay listed with who removed them and why.</summary>
    public async Task<List<object>> ViewsAsync(IReadOnlyList<JobAttachment> items, CancellationToken ct)
    {
        var docIds = items.Select(a => a.DocumentId).ToList();
        var docs = await db.Documents.AsNoTracking().Where(d => docIds.Contains(d.Id)).ToDictionaryAsync(d => d.Id, ct);
        var actorIds = items.Select(a => a.UploadedByProfileId).Concat(items.Where(a => a.RemovedByProfileId != null).Select(a => a.RemovedByProfileId!.Value)).Distinct().ToList();
        var names = await db.UserProfiles.AsNoTracking().Where(p => actorIds.Contains(p.ProfileId)).ToDictionaryAsync(p => p.ProfileId, p => p.DisplayName, ct);
        object Actor(Guid id) => new { profileId = id, displayName = names.GetValueOrDefault(id, "Unknown profile") };
        return items.Select(a =>
        {
            var d = docs[a.DocumentId];
            return (object)new
            {
                id = a.Id, jobId = a.JobId, documentId = a.DocumentId, fileName = d.OriginalFileName, contentType = d.ContentType, byteLength = d.ByteLength, sha256 = d.Sha256,
                caption = a.Caption, replacementLineId = a.ReplacementLineId, uploadedBy = Actor(a.UploadedByProfileId), uploadedUtc = a.UploadedUtc, state = a.State,
                removal = a.State == AttachmentStates.Removed ? new { by = Actor(a.RemovedByProfileId!.Value), utc = a.RemovedUtc, reason = a.RemovedReason } : null,
            };
        }).ToList();
    }
}
