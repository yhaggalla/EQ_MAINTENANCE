using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Files;
using Cict.EqMaintenance.Domain.Work;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

/// <summary>
/// P08 protected documents (DATA_CONTRACT s3.9): Document, DocumentLink and JobAttachment. The storage key is unique and never
/// exposed; reference kinds are de-duplicated by sha256 (FILE04); links are unique per target and page so a repeat import is a
/// no-op. Every relationship is NO ACTION.
/// </summary>
public sealed partial class EqDbContext
{
    public DbSet<Document> Documents => Set<Document>();
    public DbSet<DocumentLink> DocumentLinks => Set<DocumentLink>();
    public DbSet<JobAttachment> JobAttachments => Set<JobAttachment>();

    private static void ConfigureDocuments(ModelBuilder b)
    {
        b.Entity<Document>(e =>
        {
            e.ToTable("Document", t =>
            {
                t.HasCheckConstraint("CK_Document_Kind", $"[Kind] IN {In([.. DocumentKinds.All])}");
                t.HasCheckConstraint("CK_Document_State", $"[State] IN {In(DocumentStates.Active, DocumentStates.Removed)}");
                t.HasCheckConstraint("CK_Document_Sha", "LEN([Sha256]) = 64 AND [Sha256] NOT LIKE '%[^0-9a-f]%'");
                t.HasCheckConstraint("CK_Document_Length", "[ByteLength] > 0");
                t.HasCheckConstraint("CK_Document_Origin", "[UploadedByProfileId] IS NOT NULL OR [ImportBatchId] IS NOT NULL");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.OriginalFileName).HasMaxLength(200).IsRequired();
            e.Property(x => x.StorageKey).HasMaxLength(400).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.StorageKey).IsUnique();
            e.Property(x => x.ContentType).HasMaxLength(100).IsUnicode(false).IsRequired();
            e.Property(x => x.Sha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.DrawingNumber).HasMaxLength(64);
            e.Property(x => x.Title).HasMaxLength(300);
            e.Property(x => x.SourceRelativePath).HasMaxLength(400);
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            Utc(e, x => x.CreatedUtc);
            // FILE04: the same reference content is imported once per kind.
            e.HasIndex(x => new { x.Kind, x.Sha256 }).IsUnique().HasDatabaseName("UX_Document_ReferenceSha")
                .HasFilter($"[Kind] IN {In([.. DocumentKinds.Reference])}");
            e.HasIndex(x => x.DrawingNumber);
            e.HasOne<ReferenceImportBatch>().WithMany().HasForeignKey(x => x.ImportBatchId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.UploadedByProfileId);
        });

        b.Entity<DocumentLink>(e =>
        {
            e.ToTable("DocumentLink", t =>
            {
                t.HasCheckConstraint("CK_DocumentLink_Target", $"[TargetType] IN {In([.. LinkTargets.All])}");
                t.HasCheckConstraint("CK_DocumentLink_Key", $"([TargetType] = '{LinkTargets.SceneNode}' AND LEN([TargetKey]) > 0) OR ([TargetType] <> '{LinkTargets.SceneNode}' AND [TargetKey] = '')");
                t.HasCheckConstraint("CK_DocumentLink_Page", "[PdfPage] >= 0");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.TargetType).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.TargetKey).HasMaxLength(200).IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);
            Utc(e, x => x.CreatedUtc);
            e.HasIndex(x => new { x.DocumentId, x.TargetType, x.TargetId, x.TargetKey, x.PdfPage }).IsUnique();
            e.HasIndex(x => new { x.TargetType, x.TargetId, x.TargetKey });
            e.HasOne<Document>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ReferenceImportBatch>().WithMany().HasForeignKey(x => x.ImportBatchId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<JobAttachment>(e =>
        {
            e.ToTable("JobAttachment", t =>
            {
                t.HasCheckConstraint("CK_JobAttachment_State", $"[State] IN {In(AttachmentStates.Active, AttachmentStates.Removed)}");
                t.HasCheckConstraint("CK_JobAttachment_Removed",
                    $"([State] = '{AttachmentStates.Active}' AND [RemovedUtc] IS NULL AND [RemovedByProfileId] IS NULL) OR ([State] = '{AttachmentStates.Removed}' AND [RemovedUtc] IS NOT NULL AND [RemovedByProfileId] IS NOT NULL AND [RemovedReason] IS NOT NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Caption).HasMaxLength(500);
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RemovedReason).HasMaxLength(500);
            Utc(e, x => x.UploadedUtc, x => x.RemovedUtc);
            // One evidence document belongs to exactly one job (DATA s3.9).
            e.HasIndex(x => x.DocumentId).IsUnique();
            e.HasIndex(x => new { x.JobId, x.UploadedUtc });
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Document>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ReplacementLine>().WithMany().HasForeignKey(x => x.ReplacementLineId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.UploadedByProfileId, x => x.RemovedByProfileId);
        });
    }
}
