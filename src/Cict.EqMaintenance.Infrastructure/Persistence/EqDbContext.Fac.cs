using Cict.EqMaintenance.Domain.Fac;
using Cict.EqMaintenance.Domain.Files;
using Microsoft.EntityFrameworkCore;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

/// <summary>
/// P08B FAC section (DATA_CONTRACT s17): lists, master-list jobs, cycles, append-only progress updates, holds, photos, staged
/// uploads, Admin corrections, import batches, settings and the data version. No FAC table references an EQ equipment, position or
/// special job (SOW V2 s2). Relational backstops: completed quantity never above the target, one open rolling cycle per job, one
/// cycle per job and period, imported jobs unique by (SourceRow, SourceSplitIndex). Every relationship is NO ACTION.
/// </summary>
public sealed partial class EqDbContext
{
    public const string FacJobNumberSequence = "FacJobNumber";

    public DbSet<FacDiscipline> FacDisciplines => Set<FacDiscipline>();
    public DbSet<FacJobType> FacJobTypes => Set<FacJobType>();
    public DbSet<FacFrequency> FacFrequencies => Set<FacFrequency>();
    public DbSet<FacJob> FacJobs => Set<FacJob>();
    public DbSet<FacCycle> FacCycles => Set<FacCycle>();
    public DbSet<FacProgressUpdate> FacProgressUpdates => Set<FacProgressUpdate>();
    public DbSet<FacHoldEvent> FacHoldEvents => Set<FacHoldEvent>();
    public DbSet<FacPhoto> FacPhotos => Set<FacPhoto>();
    public DbSet<FacUpload> FacUploads => Set<FacUpload>();
    public DbSet<FacCorrection> FacCorrections => Set<FacCorrection>();
    public DbSet<FacImportBatch> FacImportBatches => Set<FacImportBatch>();
    public DbSet<FacSettings> FacSettings => Set<FacSettings>();
    public DbSet<FacDataVersion> FacDataVersions => Set<FacDataVersion>();

    private static void ConfigureFac(ModelBuilder b)
    {
        b.HasSequence<long>(FacJobNumberSequence, Schema).StartsAt(1).IncrementsBy(1);

        b.Entity<FacDiscipline>(e =>
        {
            e.ToTable("FacDiscipline");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<FacJobType>(e =>
        {
            e.ToTable("FacJobType", t => t.HasCheckConstraint("CK_FacJobType_Icon", "[Icon] IN ('inspection', 'service', 'generic')"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(100).IsRequired();
            e.Property(x => x.Icon).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<FacFrequency>(e =>
        {
            e.ToTable("FacFrequency", t =>
            {
                t.HasCheckConstraint("CK_FacFrequency_Kind", $"[Kind] IN {In([.. FacFrequencyKinds.All])}");
                t.HasCheckConstraint("CK_FacFrequency_Basis", $"[CycleBasis] IN {In([.. FacCycleBases.All])}");
                // interval: exactly one of months/days > 0; other kinds: neither (s17.1).
                t.HasCheckConstraint("CK_FacFrequency_Interval",
                    "([Kind] = 'interval' AND (([IntervalMonths] > 0 AND [IntervalDays] IS NULL) OR ([IntervalDays] > 0 AND [IntervalMonths] IS NULL))) OR " +
                    "([Kind] <> 'interval' AND [IntervalMonths] IS NULL AND [IntervalDays] IS NULL)");
                // period basis only for Daily (1 day) and Weekly (7 days).
                t.HasCheckConstraint("CK_FacFrequency_Period", "[CycleBasis] = 'rolling' OR ([Kind] = 'interval' AND [IntervalDays] IN (1, 7))");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Label).HasMaxLength(100).IsRequired();
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.CycleBasis).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<FacJob>(e =>
        {
            e.ToTable("FacJob", t =>
            {
                t.HasCheckConstraint("CK_FacJob_Quantity", $"[Quantity] >= 1 AND [Quantity] <= {FacRules.MaxQuantity}");
                t.HasCheckConstraint("CK_FacJob_Kind", $"[Kind] IN {In([.. FacKinds.All])}");
                t.HasCheckConstraint("CK_FacJob_State", $"[State] IN {In([.. FacJobStates.All])}");
                t.HasCheckConstraint("CK_FacJob_Mode", $"[Mode] IS NULL OR [Mode] IN {In([.. FacModes.All])}");
                t.HasCheckConstraint("CK_FacJob_Pic", "[PicProfileId] IS NULL OR [PicName] IS NULL");
                t.HasCheckConstraint("CK_FacJob_Origin", $"[DataOrigin] IN {In([.. FacOrigins.All])}");
                t.HasCheckConstraint("CK_FacJob_ImportKey", "([DataOrigin] = 'facImport' AND [SourceRow] IS NOT NULL AND [ImportBatchId] IS NOT NULL) OR ([DataOrigin] <> 'facImport' AND [SourceRow] IS NULL)");
                t.HasCheckConstraint("CK_FacJob_Hold", "([IsOnHold] = 1 AND [HoldReason] IS NOT NULL AND [HeldSinceUtc] IS NOT NULL) OR ([IsOnHold] = 0 AND [HoldReason] IS NULL AND [HeldSinceUtc] IS NULL AND [HeldByProfileId] IS NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Number).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Number).IsUnique();
            e.Property(x => x.Name).HasMaxLength(FacRules.MaxNameLength).IsRequired();
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.PicName).HasMaxLength(200);
            e.Property(x => x.Mode).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.Remarks).HasMaxLength(FacRules.MaxRemarksLength);
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.HoldReason).HasMaxLength(500);
            e.Property(x => x.DataOrigin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.ImportedValuesHash).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.Property(x => x.DeactivatedReason).HasMaxLength(500);
            e.Property(x => x.ShowOnDashboard).HasDefaultValue(true);
            e.Property(x => x.RowVersion).IsRowVersion();
            Utc(e, x => x.HeldSinceUtc, x => x.DisplayChangedUtc, x => x.CreatedUtc, x => x.UpdatedUtc, x => x.StatusChangedUtc, x => x.DeactivatedUtc, x => x.ClosedUtc);
            // s17.2: imported jobs are unique by their source key; a null split index is a distinct value through the computed column.
            e.Property<int>("SourceSplitKey").HasComputedColumnSql("ISNULL([SourceSplitIndex], -1)", stored: true);
            e.HasIndex("SourceRow", "SourceSplitKey").IsUnique().HasDatabaseName("UX_FacJob_ImportKey").HasFilter("[DataOrigin] = 'facImport'");
            e.HasIndex(x => new { x.State, x.DisciplineId });
            e.HasOne<FacDiscipline>().WithMany().HasForeignKey(x => x.DisciplineId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacJobType>().WithMany().HasForeignKey(x => x.TypeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacFrequency>().WithMany().HasForeignKey(x => x.FrequencyId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacImportBatch>().WithMany().HasForeignKey(x => x.ImportBatchId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacPhoto>().WithMany().HasForeignKey(x => x.JobPictureId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.PicProfileId, x => x.HeldByProfileId, x => x.DisplayChangedByProfileId, x => x.CreatedByProfileId, x => x.DeactivatedByProfileId);
        });

        b.Entity<FacCycle>(e =>
        {
            e.ToTable("FacCycle", t =>
            {
                t.HasCheckConstraint("CK_FacCycle_Basis", $"[Basis] IN {In([.. FacCycleBases.All])}");
                t.HasCheckConstraint("CK_FacCycle_Period", "([Basis] = 'period' AND [PeriodStart] IS NOT NULL AND [PeriodEnd] >= [PeriodStart]) OR ([Basis] = 'rolling' AND [PeriodStart] IS NULL AND [PeriodEnd] IS NULL)");
                t.HasCheckConstraint("CK_FacCycle_DueBasis", $"[DueBasis] IN {In([.. FacDueBases.All])}");
                t.HasCheckConstraint("CK_FacCycle_Due", "([DueBasis] = 'none' AND [DueOn] IS NULL) OR ([DueBasis] <> 'none' AND [DueOn] IS NOT NULL)");
                t.HasCheckConstraint("CK_FacCycle_Quantity", "[TargetQuantity] >= 1 AND [CompletedQuantity] >= 0 AND [CompletedQuantity] <= [TargetQuantity]");
                t.HasCheckConstraint("CK_FacCycle_WorkState", $"[WorkState] IN {In([.. FacWorkStates.All])}");
                t.HasCheckConstraint("CK_FacCycle_Completed",
                    "([WorkState] = 'completed' AND [CompletedOn] IS NOT NULL AND [CompletedQuantity] = [TargetQuantity]) OR ([WorkState] <> 'completed' AND [CompletedOn] IS NULL)");
                t.HasCheckConstraint("CK_FacCycle_Opened", $"[OpenedReason] IN {In([.. FacOpenedReasons.All])}");
                t.HasCheckConstraint("CK_FacCycle_Voided", "([WorkState] = 'voided' AND [VoidedUtc] IS NOT NULL) OR ([WorkState] <> 'voided' AND [VoidedUtc] IS NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Basis).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.DueBasis).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.WorkState).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.OpenedReason).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.VoidedReason).HasMaxLength(200);
            e.Property(x => x.RowVersion).IsRowVersion();
            Utc(e, x => x.CompletedUtc, x => x.OpenedUtc, x => x.VoidedUtc);
            e.HasIndex(x => new { x.FacJobId, x.Sequence }).IsUnique();
            // C1: one open rolling cycle per job.
            e.HasIndex(x => x.FacJobId).IsUnique().HasDatabaseName("UX_FacCycle_OneOpenRolling")
                .HasFilter("[Basis] = 'rolling' AND [WorkState] IN ('pending', 'inProgress')");
            // C2: one live cycle per job and period (a voided period cycle keeps its row).
            e.HasIndex(x => new { x.FacJobId, x.PeriodStart }).IsUnique().HasDatabaseName("UX_FacCycle_Period")
                .HasFilter("[Basis] = 'period' AND [WorkState] <> 'voided'");
            e.HasIndex(x => new { x.WorkState, x.CompletedOn });
            e.HasOne<FacJob>().WithMany().HasForeignKey(x => x.FacJobId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.CompletedByProfileId);
        });

        b.Entity<FacProgressUpdate>(e =>
        {
            e.ToTable("FacProgressUpdate", t =>
            {
                t.HasCheckConstraint("CK_FacProgressUpdate_Kind", $"[Kind] IN {In([.. FacUpdateKinds.All])}");
                t.HasCheckConstraint("CK_FacProgressUpdate_State", $"[State] IN {In([.. FacUpdateStates.All])}");
                // D-315: quantity >= 1, except a confirming update of a cycle already at its target.
                t.HasCheckConstraint("CK_FacProgressUpdate_Quantity", $"[Quantity] >= 1 OR ([Quantity] = 0 AND [CompletesCycle] = 1)");
                t.HasCheckConstraint("CK_FacProgressUpdate_Actor", "[ActorProfileId] IS NOT NULL OR [Kind] = 'importOpening'");
                t.HasCheckConstraint("CK_FacProgressUpdate_Photos", $"[PhotoCount] BETWEEN 0 AND {FacRules.MaxPhotosPerUpdate}");
                t.HasCheckConstraint("CK_FacProgressUpdate_Ordinal", "[Ordinal] >= 1");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Note).HasMaxLength(FacRules.MaxNoteLength);
            e.Property(x => x.State).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.IdempotencyKey).HasMaxLength(64).IsUnicode(false);
            Utc(e, x => x.RecordedUtc, x => x.UndoneUtc);
            e.HasIndex(x => new { x.FacJobId, x.Ordinal }).IsUnique();
            e.HasIndex(x => new { x.FacCycleId, x.State });
            e.HasIndex(x => x.RecordedUtc);
            e.HasOne<FacJob>().WithMany().HasForeignKey(x => x.FacJobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacCycle>().WithMany().HasForeignKey(x => x.FacCycleId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacCorrection>().WithMany().HasForeignKey(x => x.FacCorrectionId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<FacHoldEvent>(e =>
        {
            e.ToTable("FacHoldEvent", t =>
            {
                t.HasCheckConstraint("CK_FacHoldEvent_Kind", "[Kind] IN ('hold', 'release')");
                t.HasCheckConstraint("CK_FacHoldEvent_Reason", "[Kind] = 'release' OR LEN([Reason]) > 0");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            Utc(e, x => x.OccurredUtc);
            e.HasIndex(x => new { x.FacJobId, x.OccurredUtc });
            e.HasOne<FacJob>().WithMany().HasForeignKey(x => x.FacJobId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<FacPhoto>(e =>
        {
            e.ToTable("FacPhoto", t =>
            {
                t.HasCheckConstraint("CK_FacPhoto_Purpose", $"[Purpose] IN {In([.. FacPhotoPurposes.All])}");
                t.HasCheckConstraint("CK_FacPhoto_Update", "([Purpose] = 'completion' AND [FacProgressUpdateId] IS NOT NULL) OR ([Purpose] = 'jobPicture' AND [FacProgressUpdateId] IS NULL)");
                t.HasCheckConstraint("CK_FacPhoto_State", $"[State] IN {In([.. FacPhotoStates.All])}");
                t.HasCheckConstraint("CK_FacPhoto_Removed",
                    "([State] = 'removed' AND [RemovedUtc] IS NOT NULL AND [RemovedByProfileId] IS NOT NULL AND [RemovedReason] IS NOT NULL) OR ([State] <> 'removed' AND [RemovedUtc] IS NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Purpose).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RemovedReason).HasMaxLength(500);
            Utc(e, x => x.UploadedUtc, x => x.RemovedUtc);
            e.HasIndex(x => x.DocumentId).IsUnique();
            e.HasIndex(x => x.ThumbnailDocumentId).IsUnique();
            e.HasIndex(x => new { x.FacJobId, x.UploadedUtc });
            e.HasIndex(x => x.FacProgressUpdateId);
            e.HasOne<FacJob>().WithMany().HasForeignKey(x => x.FacJobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacProgressUpdate>().WithMany().HasForeignKey(x => x.FacProgressUpdateId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Document>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Document>().WithMany().HasForeignKey(x => x.ThumbnailDocumentId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.UploadedByProfileId, x => x.RemovedByProfileId);
        });

        b.Entity<FacUpload>(e =>
        {
            e.ToTable("FacUpload", t => t.HasCheckConstraint("CK_FacUpload_Purpose", $"[Purpose] IN {In([.. FacUploadPurposes.All])}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Purpose).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.StorageKey).HasMaxLength(400).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.StorageKey).IsUnique();
            e.Property(x => x.ThumbStorageKey).HasMaxLength(400).IsUnicode(false);
            e.Property(x => x.Sha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.ThumbSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.Property(x => x.ContentType).HasMaxLength(100).IsUnicode(false).IsRequired();
            e.Property(x => x.OriginalFileName).HasMaxLength(200).IsRequired();
            Utc(e, x => x.CreatedUtc, x => x.ExpiresUtc, x => x.ConsumedUtc);
            e.HasIndex(x => new { x.ConsumedUtc, x.ExpiresUtc });
            Actors(e, x => x.UploaderProfileId);
        });

        b.Entity<FacCorrection>(e =>
        {
            e.ToTable("FacCorrection", t => t.HasCheckConstraint("CK_FacCorrection_Reason", "LEN([Reason]) > 0"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Reason).HasMaxLength(500).IsRequired();
            e.Property(x => x.ItemsJson).IsRequired();
            Utc(e, x => x.OccurredUtc);
            e.HasIndex(x => new { x.FacJobId, x.OccurredUtc });
            e.HasOne<FacJob>().WithMany().HasForeignKey(x => x.FacJobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<FacCycle>().WithMany().HasForeignKey(x => x.FacCycleId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<FacImportBatch>(e =>
        {
            e.ToTable("FacImportBatch", t => t.HasCheckConstraint("CK_FacImportBatch_Source", "[SourceKind] IN ('bundledReference', 'uploadedJson')"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.SourceKind).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.SourceFileSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.SheetSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.PreviewHash).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.CountsJson).HasMaxLength(2000).IsRequired();
            e.Property(x => x.ResolutionsJson).IsRequired();
            Utc(e, x => x.ConfirmedUtc);
            Actors(e, x => x.ConfirmedByProfileId);
        });

        b.Entity<FacSettings>(e =>
        {
            e.ToTable("FacSettings", t =>
            {
                t.HasCheckConstraint("CK_FacSettings_Single", "[Id] = 1");
                t.HasCheckConstraint("CK_FacSettings_Ranges", "[DueSoonDays] BETWEEN 1 AND 60 AND [DashboardRefreshSeconds] BETWEEN 30 AND 600 AND [DashboardScrollPixelsPerSecond] BETWEEN 5 AND 80");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<FacDataVersion>(e =>
        {
            e.ToTable("FacDataVersion", t => t.HasCheckConstraint("CK_FacDataVersion_Single", "[Id] = 1"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
        });
    }
}
