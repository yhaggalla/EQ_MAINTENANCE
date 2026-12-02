using Cict.EqMaintenance.Domain.Access;
using Cict.EqMaintenance.Domain.Audit;
using Cict.EqMaintenance.Domain.Catalogue;
using Cict.EqMaintenance.Domain.Fleet;
using Cict.EqMaintenance.Domain.Parameters;
using Cict.EqMaintenance.Domain.Scene;
using Cict.EqMaintenance.Domain.Work;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Cict.EqMaintenance.Infrastructure.Persistence;

/// <summary>
/// P06 relational model (DATA_CONTRACT s3, s14.2, s16). Equipment-parent consistency is enforced by composite foreign keys that
/// reference declared alternate keys, so a sub instance, position, job target, line, installation, register row or binding entry of
/// another equipment item cannot be stored even if the application check were bypassed (ADM03). Every relationship is
/// NO ACTION: business and history rows are never cascade-deleted.
/// </summary>
public sealed partial class EqDbContext
{
    public DbSet<MainMechanismDefinition> MainMechanismDefinitions => Set<MainMechanismDefinition>();
    public DbSet<SubMechanismDefinition> SubMechanismDefinitions => Set<SubMechanismDefinition>();
    public DbSet<EquipmentType> EquipmentTypes => Set<EquipmentType>();
    public DbSet<EquipmentModel> EquipmentModels => Set<EquipmentModel>();
    public DbSet<ModelApplicability> ModelApplicabilities => Set<ModelApplicability>();
    public DbSet<PositionTemplate> PositionTemplates => Set<PositionTemplate>();
    public DbSet<Equipment> Equipment => Set<Equipment>();
    public DbSet<OperationalStatusChange> OperationalStatusChanges => Set<OperationalStatusChange>();
    public DbSet<MainMechanismInstance> MainMechanismInstances => Set<MainMechanismInstance>();
    public DbSet<SubMechanismInstance> SubMechanismInstances => Set<SubMechanismInstance>();
    public DbSet<PartPosition> PartPositions => Set<PartPosition>();
    public DbSet<SparePartType> SparePartTypes => Set<SparePartType>();
    public DbSet<EqSettings> EqSettings => Set<EqSettings>();
    public DbSet<Installation> Installations => Set<Installation>();
    public DbSet<InstallationEvent> InstallationEvents => Set<InstallationEvent>();
    public DbSet<Job> Jobs => Set<Job>();
    public DbSet<ReplacementLine> ReplacementLines => Set<ReplacementLine>();
    public DbSet<JobStatusEvent> JobStatusEvents => Set<JobStatusEvent>();
    public DbSet<JobCorrection> JobCorrections => Set<JobCorrection>();
    public DbSet<IdempotencyRecord> IdempotencyRecords => Set<IdempotencyRecord>();
    public DbSet<SparePartCondition> SparePartConditions => Set<SparePartCondition>();
    public DbSet<ComponentGroup> ComponentGroups => Set<ComponentGroup>();
    public DbSet<SparePartConditionHistory> SparePartConditionHistory => Set<SparePartConditionHistory>();
    public DbSet<SparePartVisibility> SparePartVisibility => Set<SparePartVisibility>();
    public DbSet<ParameterDefinition> ParameterDefinitions => Set<ParameterDefinition>();
    public DbSet<ParameterObservation> ParameterObservations => Set<ParameterObservation>();
    public DbSet<ParameterObservationSource> ParameterObservationSources => Set<ParameterObservationSource>();
    public DbSet<ParameterValue> ParameterValues => Set<ParameterValue>();
    public DbSet<ParameterGroup> ParameterGroups => Set<ParameterGroup>();
    public DbSet<ParameterGroupMember> ParameterGroupMembers => Set<ParameterGroupMember>();
    public DbSet<ParameterGroupTarget> ParameterGroupTargets => Set<ParameterGroupTarget>();
    public DbSet<SceneModel> SceneModels => Set<SceneModel>();
    public DbSet<SceneModelVersion> SceneModelVersions => Set<SceneModelVersion>();
    public DbSet<SceneNode> SceneNodes => Set<SceneNode>();
    public DbSet<EquipmentSceneBinding> EquipmentSceneBindings => Set<EquipmentSceneBinding>();
    public DbSet<SceneBindingEntry> SceneBindingEntries => Set<SceneBindingEntry>();
    public DbSet<AccessPolicyVersion> AccessPolicyVersions => Set<AccessPolicyVersion>();
    public DbSet<AccessPolicyEntry> AccessPolicyEntries => Set<AccessPolicyEntry>();
    public DbSet<AccessPolicyChange> AccessPolicyChanges => Set<AccessPolicyChange>();
    public DbSet<ReferenceImportBatch> ReferenceImportBatches => Set<ReferenceImportBatch>();

    public const string JobNumberSequence = "JobNumber";

    private static string In(params string[] values) => "(" + string.Join(", ", values.Select(v => $"'{v}'")) + ")";

    private static void Utc<T>(EntityTypeBuilder<T> e, params System.Linq.Expressions.Expression<Func<T, object?>>[] props) where T : class
    {
        foreach (var p in props) e.Property(p).HasColumnType("datetime2(3)");
    }

    /// <summary>Actor columns reference the local profile projection (DATA_CONTRACT s1 "Actor references"); profiles are never deleted.</summary>
    private static void Actors<T>(EntityTypeBuilder<T> e, params System.Linq.Expressions.Expression<Func<T, object?>>[] props) where T : class
    {
        foreach (var p in props) e.HasOne<Domain.Users.UserProfile>().WithMany().HasForeignKey(p).OnDelete(DeleteBehavior.NoAction);
    }

    private static void ConfigureDomain(ModelBuilder b)
    {
        b.HasSequence<long>(JobNumberSequence, Schema).StartsAt(1).IncrementsBy(1);

        // ---------------------------------------------------------------- catalogue (s3.1)
        b.Entity<MainMechanismDefinition>(e =>
        {
            e.ToTable("MainMechanismDefinition", t =>
            {
                t.HasCheckConstraint("CK_MainDef_Code", "LEN([Code]) = 2 AND [Code] NOT LIKE '%[^0-9]%' AND [Code] <> '10' AND [Code] <> '00'");
                t.HasCheckConstraint("CK_MainDef_Origin", $"[Origin] IN {In("referenceImport", "admin")}");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(8).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.SourceName).HasMaxLength(200);
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.ImportedValuesHash).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<SubMechanismDefinition>(e =>
        {
            e.ToTable("SubMechanismDefinition", t =>
            {
                t.HasCheckConstraint("CK_SubDef_Code", "LEN([Code]) = 3 AND [Code] NOT LIKE '%[^0-9]%'");
                t.HasCheckConstraint("CK_SubDef_Reserved", "[IsReserved] = 0 OR ([IsActive] = 0 AND [Name] IS NULL)");
                t.HasCheckConstraint("CK_SubDef_Named", "[IsReserved] = 1 OR [Name] IS NOT NULL");
                t.HasCheckConstraint("CK_SubDef_Origin", $"[Origin] IN {In("referenceImport", "admin")}");
                t.HasCheckConstraint("CK_SubDef_NameDecision", $"[NameDecision] IN {In([.. NameDecisions.All])}");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.MainDefinitionId }).HasName("AK_SubDef_Id_Main");
            e.Property(x => x.Code).HasMaxLength(8).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.SourceName).HasMaxLength(200);
            e.Property(x => x.Description).HasMaxLength(2000);
            e.Property(x => x.SourceDescription).HasMaxLength(2000);
            e.Property(x => x.NameDecision).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.ImportedValuesHash).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne(x => x.Main).WithMany().HasForeignKey(x => x.MainDefinitionId).OnDelete(DeleteBehavior.NoAction);
        });

        // ---------------------------------------------------------------- types, models, applicability, templates (s3.2)
        b.Entity<EquipmentType>(e =>
        {
            e.ToTable("EquipmentType", t => t.HasCheckConstraint("CK_EquipmentType_Origin", $"[Origin] IN {In("referenceImport", "admin")}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(16).IsRequired();
            e.HasAlternateKey(x => x.Code).HasName("AK_EquipmentType_Code");
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<EquipmentModel>(e =>
        {
            e.ToTable("EquipmentModel", t =>
            {
                t.HasCheckConstraint("CK_EquipmentModel_Status", $"[Status] IN {In("draft", "active", "retired")}");
                t.HasCheckConstraint("CK_EquipmentModel_Origin", $"[Origin] IN {In("referenceImport", "admin")}");
                t.HasCheckConstraint("CK_EquipmentModel_Revision", "[TemplateRevision] >= 0");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(4000);
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<EquipmentType>().WithMany().HasForeignKey(x => x.EquipmentTypeId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<ModelApplicability>(e =>
        {
            e.ToTable("ModelApplicability", t => t.HasCheckConstraint("CK_ModelApplicability_State", $"[State] IN {In([.. ApplicabilityStates.All])}"));
            e.HasKey(x => new { x.EquipmentModelId, x.SubDefinitionId });
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Note).HasMaxLength(2000);
            e.Property(x => x.SourceReference).HasMaxLength(300);
            Utc(e, x => x.UpdatedUtc);
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SubMechanismDefinition>().WithMany().HasForeignKey(x => x.SubDefinitionId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.UpdatedByProfileId);
        });

        b.Entity<SparePartType>(e =>
        {
            e.ToTable("SparePartType", t => t.HasCheckConstraint("CK_SparePartType_Life", "[DefaultExpectedLifeMonths] IS NULL OR [DefaultExpectedLifeMonths] BETWEEN 1 AND 600"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(32).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
        });

        b.Entity<PositionTemplate>(e =>
        {
            e.ToTable("PositionTemplate", t =>
            {
                t.HasCheckConstraint("CK_PositionTemplate_Status", $"[Status] IN {In("draft", "confirmed", "deactivated")}");
                t.HasCheckConstraint("CK_PositionTemplate_Kind", $"[PositionKind] IN {In([.. PositionKinds.All])}");
                t.HasCheckConstraint("CK_PositionTemplate_NotContainer", "[SemanticKey] NOT LIKE 'container.%'");
                t.HasCheckConstraint("CK_PositionTemplate_Serialized", "[PositionKind] <> 'serialized' OR [DefaultUom] = 'ea'");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.SemanticKey).HasMaxLength(128).IsUnicode(false).IsRequired();
            e.HasIndex(x => new { x.EquipmentModelId, x.SemanticKey }).IsUnique();
            e.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
            e.Property(x => x.PositionKind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Category).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.DefaultUom).HasMaxLength(16).IsRequired();
            e.Property(x => x.NominalQuantity).HasPrecision(12, 3);
            e.Property(x => x.SourceReferencesJson).HasMaxLength(4000).IsRequired();
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            Utc(e, x => x.CreatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SubMechanismDefinition>().WithMany().HasForeignKey(x => x.SubDefinitionId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SparePartType>().WithMany().HasForeignKey(x => x.SparePartTypeId).OnDelete(DeleteBehavior.NoAction);
        });

        // ---------------------------------------------------------------- equipment and manual status (s3.3, s3.7)
        b.Entity<Equipment>(e =>
        {
            e.ToTable("Equipment", t =>
            {
                t.HasCheckConstraint("CK_Equipment_Lifecycle", $"[Lifecycle] IN {In("active", "retired")}");
                t.HasCheckConstraint("CK_Equipment_Status", $"[CurrentStatus] IN {In([.. OperationalStatuses.All])}");
                t.HasCheckConstraint("CK_Equipment_ModelAssociation",
                    "([ModelAssociationState] = 'unassigned' AND [EquipmentModelId] IS NULL) OR ([ModelAssociationState] = 'verified' AND [EquipmentModelId] IS NOT NULL)");
                t.HasCheckConstraint("CK_Equipment_Retired", "[Lifecycle] = 'active' OR ([RetiredUtc] IS NOT NULL AND [RetiredReason] IS NOT NULL)");
                t.HasCheckConstraint("CK_Equipment_Origin", $"[DataOrigin] IN {In("admin", "referenceImport", "developmentFixture")}");
                t.HasCheckConstraint("CK_Equipment_NormalizedCode", "[NormalizedCode] = UPPER(LTRIM(RTRIM([Code])))");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(32).IsRequired();
            e.Property(x => x.NormalizedCode).HasMaxLength(32).IsRequired();
            e.HasIndex(x => x.NormalizedCode).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200);
            e.Property(x => x.ModelAssociationState).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.ModelAssociationNote).HasMaxLength(500);
            e.Property(x => x.Lifecycle).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RetiredReason).HasMaxLength(500);
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.Manufacturer).HasMaxLength(200);
            e.Property(x => x.CurrentStatus).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.DataOrigin).HasMaxLength(24).IsUnicode(false).IsRequired();
            Utc(e, x => x.ModelAssociatedUtc, x => x.RetiredUtc, x => x.CurrentStatusSinceUtc, x => x.LastActivityUtc, x => x.CreatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<EquipmentType>().WithMany().HasForeignKey(x => x.EquipmentTypeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
            // The current status event must be one of this equipment's own events (E2).
            e.HasOne<OperationalStatusChange>().WithMany()
                .HasForeignKey(x => new { x.CurrentStatusChangeId, x.Id })
                .HasPrincipalKey(c => new { c.Id, c.EquipmentId })
                .HasConstraintName("FK_Equipment_CurrentStatusChange")
                .OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.EquipmentTypeId, x.Lifecycle });
            Actors(e, x => x.ModelAssociatedByProfileId, x => x.RetiredByProfileId, x => x.CreatedByProfileId);
        });

        b.Entity<OperationalStatusChange>(e =>
        {
            e.ToTable("OperationalStatusChange", t =>
            {
                t.HasCheckConstraint("CK_StatusChange_Status", $"[Status] IN {In([.. OperationalStatuses.All])}");
                t.HasCheckConstraint("CK_StatusChange_Previous", $"[PreviousStatus] IS NULL OR [PreviousStatus] IN {In([.. OperationalStatuses.All])}");
                t.HasCheckConstraint("CK_StatusChange_Kind", $"[Kind] IN {In("initialization", "change")}");
                t.HasCheckConstraint("CK_StatusChange_IsolatedReason", "[Status] <> 'isolated' OR [Reason] IS NOT NULL");
                t.HasCheckConstraint("CK_StatusChange_Init", "([Kind] = 'initialization' AND [PreviousStatus] IS NULL AND [PreviousChangeId] IS NULL) OR ([Kind] = 'change' AND [PreviousStatus] IS NOT NULL AND [PreviousChangeId] IS NOT NULL)");
                t.HasCheckConstraint("CK_StatusChange_Sequence", "[Sequence] >= 1");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId }).HasName("AK_StatusChange_Id_Equipment");
            e.HasIndex(x => new { x.EquipmentId, x.Sequence }).IsUnique();
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.PreviousStatus).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            Utc(e, x => x.EffectiveUtc);
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.RelatedJobId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.RecordedByProfileId);
        });

        // ---------------------------------------------------------------- instances and positions (s3.4)
        b.Entity<MainMechanismInstance>(e =>
        {
            e.ToTable("MainMechanismInstance", t => t.HasCheckConstraint("CK_MainInstance_State", $"[State] IN {In("active", "deactivated")}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId }).HasName("AK_MainInstance_Id_Equipment");
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId, x.MainDefinitionId }).HasName("AK_MainInstance_Id_Equipment_Def");
            e.HasIndex(x => new { x.EquipmentId, x.MainDefinitionId }).IsUnique();
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            Utc(e, x => x.CreatedUtc);
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<MainMechanismDefinition>().WithMany().HasForeignKey(x => x.MainDefinitionId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.CreatedByProfileId);
        });

        b.Entity<SubMechanismInstance>(e =>
        {
            e.ToTable("SubMechanismInstance", t => t.HasCheckConstraint("CK_SubInstance_State", $"[State] IN {In("active", "deactivated")}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId }).HasName("AK_SubInstance_Id_Equipment");
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId, x.MainInstanceId }).HasName("AK_SubInstance_Id_Equipment_Main");
            e.HasIndex(x => new { x.EquipmentId, x.SubDefinitionId }).IsUnique();
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            Utc(e, x => x.CreatedUtc);
            // A sub instance under another equipment's main, or under a main of the wrong definition, cannot exist (ADM03).
            e.HasOne<MainMechanismInstance>().WithMany()
                .HasForeignKey(x => new { x.MainInstanceId, x.EquipmentId, x.MainDefinitionId })
                .HasPrincipalKey(m => new { m.Id, m.EquipmentId, m.MainDefinitionId })
                .HasConstraintName("FK_SubInstance_MainInstance_Chain")
                .OnDelete(DeleteBehavior.NoAction);
            // The sub definition must belong to that main definition.
            e.HasOne<SubMechanismDefinition>().WithMany()
                .HasForeignKey(x => new { x.SubDefinitionId, x.MainDefinitionId })
                .HasPrincipalKey(d => new { d.Id, d.MainDefinitionId })
                .HasConstraintName("FK_SubInstance_SubDefinition_Parent")
                .OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.CreatedByProfileId);
        });

        b.Entity<ComponentGroup>(e =>
        {
            e.ToTable("ComponentGroup", t => t.HasCheckConstraint("CK_ComponentGroup_Level",
                "([Level] = 1 AND [ParentId] IS NULL) OR ([Level] IN (2, 3) AND [ParentId] IS NOT NULL)"));
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.NormalizedName).HasMaxLength(200).IsRequired();
            e.Property(x => x.LegacySubCode).HasMaxLength(3).IsUnicode(false);
            e.Property(x => x.AnchorKey).HasMaxLength(128).IsUnicode(false);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasIndex(x => new { x.EquipmentTypeId, x.Level, x.ParentId, x.NormalizedName }).IsUnique().HasFilter(null);
            e.HasOne<EquipmentType>().WithMany().HasForeignKey(x => x.EquipmentTypeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ComponentGroup>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<PartPosition>(e =>
        {
            e.ToTable("PartPosition", t =>
            {
                t.HasCheckConstraint("CK_PartPosition_State", $"[State] IN {In("draft", "active", "deactivated")}");
                t.HasCheckConstraint("CK_PartPosition_Kind", $"[PositionKind] IN {In([.. PositionKinds.All])}");
                t.HasCheckConstraint("CK_PartPosition_NotContainer", "[SemanticKey] NOT LIKE 'container.%'");
                t.HasCheckConstraint("CK_PartPosition_Serialized", "[PositionKind] <> 'serialized' OR ([Uom] = 'ea' AND ([NominalQuantity] IS NULL OR [NominalQuantity] = 1))");
                t.HasCheckConstraint("CK_PartPosition_SparePart", "[IsMajorSparePart] = 0 OR [SparePartTypeId] IS NOT NULL OR [ComponentSubAssemblyId] IS NOT NULL");
                t.HasCheckConstraint("CK_PartPosition_Life", "[ExpectedLifeMonthsOverride] IS NULL OR [ExpectedLifeMonthsOverride] BETWEEN 1 AND 600");
                t.HasCheckConstraint("CK_PartPosition_Confirmed", "[State] = 'draft' OR [ConfirmedUtc] IS NOT NULL");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId }).HasName("AK_PartPosition_Id_Equipment");
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId, x.SubInstanceId, x.MainInstanceId }).HasName("AK_PartPosition_Chain");
            e.HasIndex(x => new { x.EquipmentId, x.SemanticKey }).IsUnique();
            e.Property(x => x.SemanticKey).HasMaxLength(128).IsUnicode(false).IsRequired();
            e.Property(x => x.DisplayName).HasMaxLength(200).IsRequired();
            e.Property(x => x.PositionKind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Category).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.Uom).HasMaxLength(16).IsRequired();
            e.Property(x => x.NominalQuantity).HasPrecision(12, 3);
            e.Property(x => x.ComponentQuantity).HasPrecision(12, 3);
            e.Property(x => x.ComponentLifeMonths).HasPrecision(8, 3);
            e.Property(x => x.ComponentSpecification).HasMaxLength(2000);
            e.Property(x => x.ComponentManualPage).HasMaxLength(200);
            e.Property(x => x.ComponentIdentity).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.ComponentAnchorKey).HasMaxLength(128).IsUnicode(false);
            e.HasIndex(x => new { x.EquipmentId, x.ComponentSubAssemblyId, x.ComponentIdentity }).IsUnique();
            e.HasOne<ComponentGroup>().WithMany().HasForeignKey(x => x.ComponentSubAssemblyId).OnDelete(DeleteBehavior.NoAction);
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.SourceReferencesJson).HasMaxLength(4000).IsRequired();
            Utc(e, x => x.ConfirmedUtc, x => x.CreatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            // The stored ancestor chain must be one sub instance of the same equipment under the same main instance (ADM03).
            e.HasOne<SubMechanismInstance>().WithMany()
                .HasForeignKey(x => new { x.SubInstanceId, x.EquipmentId, x.MainInstanceId })
                .HasPrincipalKey(s => new { s.Id, s.EquipmentId, s.MainInstanceId })
                .HasConstraintName("FK_PartPosition_SubInstance_Chain")
                .OnDelete(DeleteBehavior.NoAction);
            e.HasOne<PositionTemplate>().WithMany().HasForeignKey(x => x.PositionTemplateId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SparePartType>().WithMany().HasForeignKey(x => x.SparePartTypeId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ConfirmedByProfileId, x => x.CreatedByProfileId);
        });

        b.Entity<EqSettings>(e =>
        {
            e.ToTable("EqSettings", t =>
            {
                t.HasCheckConstraint("CK_EqSettings_Single", "[Id] = 1");
                t.HasCheckConstraint("CK_EqSettings_DueSoon", "[SparePartDueSoonDays] BETWEEN 1 AND 365");
                t.HasCheckConstraint("CK_EqSettings_Refresh", "[FleetRefreshSeconds] BETWEEN 15 AND 3600");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            Utc(e, x => x.UpdatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            Actors(e, x => x.UpdatedByProfileId);
        });

        // ---------------------------------------------------------------- jobs, installations, register (P07 writes them)
        b.Entity<Job>(e =>
        {
            e.ToTable("Job", t =>
            {
                t.HasCheckConstraint("CK_Job_Scope", "([EquipmentId] IS NOT NULL AND [EquipmentTypeCode] IS NULL) OR ([EquipmentId] IS NULL AND [EquipmentTypeCode] IS NOT NULL)");
                t.HasCheckConstraint("CK_Job_TypeScopeTarget", "[EquipmentId] IS NOT NULL OR ([TargetLevel] = 'equipment')");
                t.HasCheckConstraint("CK_Job_Target",
                    "([TargetLevel] = 'equipment' AND [MainInstanceId] IS NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR " +
                    "([TargetLevel] = 'main' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR " +
                    "([TargetLevel] = 'sub' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NULL) OR " +
                    "([TargetLevel] = 'part' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NOT NULL)");
                t.HasCheckConstraint("CK_Job_Kind", $"[Kind] IN {In("repair", "replacement", "project")}");
                t.HasCheckConstraint("CK_Job_WorkStatus", $"[WorkStatus] IN {In("pending", "current", "completed")}");
                t.HasCheckConstraint("CK_Job_Priority", $"[Priority] IS NULL OR [Priority] IN {In("low", "normal", "high")}");
                t.HasCheckConstraint("CK_Job_Completed", "[WorkStatus] <> 'completed' OR ([CompletedOn] IS NOT NULL AND [CompletedUtc] IS NOT NULL AND [CompletedByProfileId] IS NOT NULL)");
                t.HasCheckConstraint("CK_Job_Cancel", "[IsCancelled] = 0 OR ([CancelledUtc] IS NOT NULL AND [CancellationReason] IS NOT NULL AND [WorkStatus] <> 'completed')");
                t.HasCheckConstraint("CK_Job_Progress", "[ProgressPercent] IS NULL OR [ProgressPercent] BETWEEN 0 AND 100");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Number).HasMaxLength(20).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Number).IsUnique();
            e.Property(x => x.EquipmentTypeCode).HasMaxLength(16);
            e.Property(x => x.TargetLevel).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Description).HasMaxLength(4000);
            e.Property(x => x.Priority).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.ResponsiblePerson).HasMaxLength(200);
            e.Property(x => x.WorkStatus).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.CompletionNote).HasMaxLength(4000);
            e.Property(x => x.ProgressNote).HasMaxLength(2000);
            e.Property(x => x.CancellationReason).HasMaxLength(500);
            e.Property(x => x.ShowOnDashboard).HasDefaultValue(true);
            Utc(e, x => x.CompletedUtc, x => x.CancelledUtc, x => x.DisplayChangedUtc, x => x.CreatedUtc, x => x.UpdatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<EquipmentType>().WithMany().HasForeignKey(x => x.EquipmentTypeCode).HasPrincipalKey(t => t.Code).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<MainMechanismInstance>().WithMany()
                .HasForeignKey(x => new { x.MainInstanceId, x.EquipmentId }).HasPrincipalKey(m => new { m.Id, m.EquipmentId })
                .HasConstraintName("FK_Job_MainInstance_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SubMechanismInstance>().WithMany()
                .HasForeignKey(x => new { x.SubInstanceId, x.EquipmentId, x.MainInstanceId }).HasPrincipalKey(s => new { s.Id, s.EquipmentId, s.MainInstanceId })
                .HasConstraintName("FK_Job_SubInstance_Chain").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId, x.SubInstanceId, x.MainInstanceId })
                .HasPrincipalKey(p => new { p.Id, p.EquipmentId, p.SubInstanceId, p.MainInstanceId })
                .HasConstraintName("FK_Job_PartPosition_Chain").OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.EquipmentId, x.WorkStatus });
            e.HasIndex(x => new { x.EquipmentTypeCode, x.WorkStatus });
            Actors(e, x => x.CompletedByProfileId, x => x.CancelledByProfileId, x => x.DisplayChangedByProfileId, x => x.CreatedByProfileId);
        });

        b.Entity<JobStatusEvent>(e =>
        {
            e.ToTable("JobStatusEvent");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.FromStatus).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.ToStatus).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.Reason).HasMaxLength(2000);
            Utc(e, x => x.OccurredUtc);
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.JobId, x.OccurredUtc });
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<JobCorrection>(e =>
        {
            e.ToTable("JobCorrection");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasIndex(x => new { x.JobId, x.Number }).IsUnique();
            e.Property(x => x.Reason).HasMaxLength(500).IsRequired();
            e.Property(x => x.ItemsJson).IsRequired();
            Utc(e, x => x.OccurredUtc);
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<ReplacementLine>(e =>
        {
            e.ToTable("ReplacementLine", t =>
            {
                t.HasCheckConstraint("CK_ReplacementLine_Mode", $"[Mode] IN {In("full", "partial")}");
                t.HasCheckConstraint("CK_ReplacementLine_State", $"[State] IN {In("committed", "voided")}");
                t.HasCheckConstraint("CK_ReplacementLine_Quantity", "[Quantity] > 0");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Mode).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RemovedQuantity).HasPrecision(12, 3);
            e.Property(x => x.RemovedItemDescription).HasMaxLength(500);
            e.Property(x => x.RemovedItemSerial).HasMaxLength(100);
            e.Property(x => x.ItemDescription).HasMaxLength(500).IsRequired();
            e.Property(x => x.Manufacturer).HasMaxLength(200);
            e.Property(x => x.ModelOrPartNumber).HasMaxLength(200);
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.Quantity).HasPrecision(12, 3);
            e.Property(x => x.Uom).HasMaxLength(16).IsRequired();
            e.Property(x => x.Note).HasMaxLength(2000);
            e.Property(x => x.ConditionRemarks).HasMaxLength(2000);
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            Utc(e, x => x.CommittedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_ReplacementLine_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<InstallationEvent>().WithMany().HasForeignKey(x => x.InstallationEventId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.JobId, x.PartPositionId }).IsUnique().HasFilter("[State] = 'committed'");
        });

        b.Entity<Installation>(e =>
        {
            e.ToTable("Installation", t =>
            {
                t.HasCheckConstraint("CK_Installation_State", $"[State] IN {In("open", "closed", "voided")}");
                t.HasCheckConstraint("CK_Installation_Kind", $"[PositionKind] IN {In([.. PositionKinds.All])}");
                t.HasCheckConstraint("CK_Installation_Quantity", "[InstalledQuantity] > 0 AND [RemainingQuantity] >= 0 AND [RemainingQuantity] <= [InstalledQuantity]");
                t.HasCheckConstraint("CK_Installation_Serialized", "[PositionKind] <> 'serialized' OR ([InstalledQuantity] = 1 AND [Uom] = 'ea')");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.PositionKind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.ItemDescription).HasMaxLength(500).IsRequired();
            e.Property(x => x.Manufacturer).HasMaxLength(200);
            e.Property(x => x.ModelOrPartNumber).HasMaxLength(200);
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.InstalledQuantity).HasPrecision(12, 3);
            e.Property(x => x.RemainingQuantity).HasPrecision(12, 3);
            e.Property(x => x.Uom).HasMaxLength(16).IsRequired();
            e.Property(x => x.State).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_Installation_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<InstallationEvent>().WithMany().HasForeignKey(x => x.InstalledByEventId).HasConstraintName("FK_Installation_InstalledByEvent").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<InstallationEvent>().WithMany().HasForeignKey(x => x.ClosedByEventId).HasConstraintName("FK_Installation_ClosedByEvent").OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => x.PartPositionId).IsUnique().HasFilter("[State] = 'open' AND [PositionKind] = 'serialized'").HasDatabaseName("UX_Installation_OneOpenSerialized");
        });

        b.Entity<InstallationEvent>(e =>
        {
            e.ToTable("InstallationEvent", t =>
            {
                t.HasCheckConstraint("CK_InstallationEvent_Kind", $"[Kind] IN {In("replacement", "baselineRecorded", "conditionReplacement")}");
                t.HasCheckConstraint("CK_InstallationEvent_Line", "([Kind] = 'replacement' AND [ReplacementLineId] IS NOT NULL) OR ([Kind] <> 'replacement' AND [ReplacementLineId] IS NULL)");
                t.HasCheckConstraint("CK_InstallationEvent_Sequence", "[Sequence] >= 1");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasIndex(x => new { x.PartPositionId, x.Sequence }).IsUnique();
            e.Property(x => x.Kind).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.RemovedQuantity).HasPrecision(12, 3);
            e.Property(x => x.RemovedItemDescription).HasMaxLength(500);
            e.Property(x => x.RemovedItemSerial).HasMaxLength(100);
            Utc(e, x => x.RecordedUtc, x => x.VoidedUtc);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_InstallationEvent_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ReplacementLine>().WithMany().HasForeignKey(x => x.ReplacementLineId).HasConstraintName("FK_InstallationEvent_ReplacementLine").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Installation>().WithMany().HasForeignKey(x => x.RemovedInstallationId).HasConstraintName("FK_InstallationEvent_RemovedInstallation").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Installation>().WithMany().HasForeignKey(x => x.InstalledInstallationId).HasConstraintName("FK_InstallationEvent_InstalledInstallation").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<JobCorrection>().WithMany().HasForeignKey(x => x.VoidedByCorrectionId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SparePartConditionHistory>().WithMany().HasForeignKey(x => x.SparePartEntryId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.RecordedByProfileId);
        });

        b.Entity<IdempotencyRecord>(e =>
        {
            e.ToTable("IdempotencyRecord");
            e.HasKey(x => new { x.ActorProfileId, x.Key });
            e.Property(x => x.Operation).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.TargetId).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.RequestHash).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            Utc(e, x => x.CreatedUtc, x => x.ExpiresUtc);
            e.HasIndex(x => x.ExpiresUtc);
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<SparePartCondition>(e =>
        {
            e.ToTable("SparePartCondition", t =>
            {
                t.HasCheckConstraint("CK_SparePartCondition_Condition", $"[Condition] IS NULL OR [Condition] IN {In("original", "replaced")}");
                t.HasCheckConstraint("CK_SparePartCondition_Dates", "([Condition] IS NULL) OR ([Condition] = 'replaced' AND [ReplacedOn] IS NOT NULL) OR ([Condition] = 'original' AND [ReplacedOn] IS NULL)");
            });
            e.HasKey(x => x.PartPositionId);
            e.Property(x => x.Condition).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.Brand).HasMaxLength(200);
            e.Property(x => x.ModelOrPartNumber).HasMaxLength(200);
            e.Property(x => x.SerialNumber).HasMaxLength(100);
            e.Property(x => x.ItemDescription).HasMaxLength(500);
            e.Property(x => x.Remarks).HasMaxLength(2000);
            e.Property(x => x.LastSource).HasMaxLength(24).IsUnicode(false).IsRequired();
            Utc(e, x => x.UpdatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_SparePartCondition_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Installation>().WithMany().HasForeignKey(x => x.CurrentInstallationId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.UpdatedByProfileId);
        });

        // U2-C50 (D-472): explicit right-card visibility choices; no row = the default.
        b.Entity<SparePartVisibility>(e =>
        {
            e.ToTable("SparePartVisibility");
            e.HasKey(x => x.PartPositionId);
            Utc(e, x => x.ChangedUtc);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_SparePartVisibility_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ChangedByProfileId);
        });

        b.Entity<SparePartConditionHistory>(e =>
        {
            e.ToTable("SparePartConditionHistory");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasIndex(x => new { x.PartPositionId, x.Revision }).IsUnique();
            e.Property(x => x.Source).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            Utc(e, x => x.OccurredUtc);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_SparePartHistory_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<Job>().WithMany().HasForeignKey(x => x.JobId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<JobCorrection>().WithMany().HasForeignKey(x => x.JobCorrectionId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ActorProfileId);
        });

        // ---------------------------------------------------------------- parameters (s3.8)
        b.Entity<ParameterDefinition>(e =>
        {
            e.ToTable("ParameterDefinition", t =>
            {
                t.HasCheckConstraint("CK_ParameterDefinition_DataType", $"[DataType] IN {In("number", "text")}");
                t.HasCheckConstraint("CK_ParameterDefinition_Use", $"[Stage1Use] IN {In("major", "technical")}");
                t.HasCheckConstraint("CK_ParameterDefinition_Origin", $"[Origin] IN {In("referenceImport", "componentReference", "admin")}");
                t.HasCheckConstraint("CK_ParameterDefinition_AdminScope", "[Origin] <> 'admin' OR [EquipmentModelId] IS NOT NULL");
            });
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.Label).HasMaxLength(200).IsRequired();
            e.Property(x => x.Unit).HasMaxLength(32);
            e.Property(x => x.DataType).HasMaxLength(8).IsUnicode(false).IsRequired();
            e.Property(x => x.Stage1Use).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.Condition).HasMaxLength(300);
            e.Property(x => x.MechanismCode).HasMaxLength(8);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<ParameterObservation>(e =>
        {
            e.ToTable("ParameterObservation", t =>
            {
                t.HasCheckConstraint("CK_ParameterObservation_Value", "([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)");
                t.HasCheckConstraint("CK_ParameterObservation_By", $"[ObservedBy] IN {In("referenceImport", "admin")}");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.ParameterCode).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.NumericValue).HasPrecision(18, 4);
            e.Property(x => x.TextValue).HasMaxLength(1000);
            e.Property(x => x.Unit).HasMaxLength(32);
            e.Property(x => x.Condition).HasMaxLength(300);
            e.Property(x => x.DrawingNumber).HasMaxLength(64);
            e.Property(x => x.Verification).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.ObservationKey).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.HasIndex(x => x.ObservationKey).IsUnique();
            e.Property(x => x.ObservedBy).HasMaxLength(24).IsUnicode(false).IsRequired();
            Utc(e, x => x.RecordedUtc);
            e.HasOne<ParameterDefinition>().WithMany().HasForeignKey(x => x.ParameterCode).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ReferenceImportBatch>().WithMany().HasForeignKey(x => x.ImportBatchId).OnDelete(DeleteBehavior.NoAction);
            e.HasMany(x => x.Sources).WithOne().HasForeignKey(s => s.ObservationId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.EquipmentModelId, x.ParameterCode });
            Actors(e, x => x.ObservedByProfileId);
        });

        b.Entity<ParameterObservationSource>(e =>
        {
            e.ToTable("ParameterObservationSource");
            e.HasKey(x => new { x.ObservationId, x.Ordinal });
            e.Property(x => x.DocumentNumber).HasMaxLength(64).IsRequired();
            e.Property(x => x.Locator).HasMaxLength(100);
        });

        b.Entity<ParameterValue>(e =>
        {
            e.ToTable("ParameterValue", t =>
            {
                t.HasCheckConstraint("CK_ParameterValue_Scope", $"[ScopeType] IN {In("equipmentModel", "equipment")}");
                t.HasCheckConstraint("CK_ParameterValue_Basis", $"[Basis] IN {In("resolvedConflict", "adminEntered", "equipmentOverride", "recordedValue")}");
                t.HasCheckConstraint("CK_ParameterValue_Value", "([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.ParameterCode).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.ScopeType).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.NumericValue).HasPrecision(18, 4);
            e.Property(x => x.TextValue).HasMaxLength(1000);
            e.Property(x => x.Unit).HasMaxLength(32);
            e.Property(x => x.Condition).HasMaxLength(300);
            e.Property(x => x.Basis).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500).IsRequired();
            e.Property(x => x.SourceNote).HasMaxLength(300);
            Utc(e, x => x.DecidedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<ParameterDefinition>().WithMany().HasForeignKey(x => x.ParameterCode).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ParameterObservation>().WithMany().HasForeignKey(x => x.SelectedObservationId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.ParameterCode, x.ScopeType, x.ScopeId }).IsUnique().HasFilter("[IsCurrent] = 1").HasDatabaseName("UX_ParameterValue_Current");
            Actors(e, x => x.DecidedByProfileId);
        });

        b.Entity<ParameterGroup>(e =>
        {
            e.ToTable("ParameterGroup");
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.Title).HasMaxLength(200).IsRequired();
            e.Property(x => x.Origin).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<ParameterGroupMember>(e =>
        {
            e.ToTable("ParameterGroupMember");
            e.HasKey(x => new { x.GroupCode, x.ParameterCode });
            e.Property(x => x.GroupCode).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.ParameterCode).HasMaxLength(64).IsUnicode(false);
            e.HasOne<ParameterGroup>().WithMany().HasForeignKey(x => x.GroupCode).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<ParameterDefinition>().WithMany().HasForeignKey(x => x.ParameterCode).OnDelete(DeleteBehavior.NoAction);
        });
        b.Entity<ParameterGroupTarget>(e =>
        {
            e.ToTable("ParameterGroupTarget", t => t.HasCheckConstraint("CK_ParameterGroupTarget_Type", $"[TargetType] IN {In("area", "node")}"));
            e.HasKey(x => new { x.GroupCode, x.TargetType, x.TargetKey });
            e.Property(x => x.GroupCode).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.TargetType).HasMaxLength(8).IsUnicode(false);
            e.Property(x => x.TargetKey).HasMaxLength(128).IsUnicode(false);
            e.HasOne<ParameterGroup>().WithMany().HasForeignKey(x => x.GroupCode).OnDelete(DeleteBehavior.NoAction);
        });

        // ---------------------------------------------------------------- scene models and bindings (s3.10)
        b.Entity<SceneModel>(e =>
        {
            e.ToTable("SceneModel");
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Code).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.HasIndex(x => x.Code).IsUnique();
            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.HasOne<EquipmentModel>().WithMany().HasForeignKey(x => x.EquipmentModelId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<SceneModelVersion>(e =>
        {
            e.ToTable("SceneModelVersion", t => t.HasCheckConstraint("CK_SceneModelVersion_Status", $"[Status] IN {In("draft", "validated", "active", "retired")}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasIndex(x => new { x.SceneModelId, x.Version }).IsUnique();
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.ManifestSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.AssetSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength();
            e.Property(x => x.GeneratorJson).HasMaxLength(2000);
            e.Property(x => x.Units).HasMaxLength(8).IsUnicode(false).IsRequired();
            e.Property(x => x.BoundsJson).HasMaxLength(400);
            e.Property(x => x.ValidationReportJson).IsRequired();
            e.Property(x => x.SourcePath).HasMaxLength(400).IsRequired();
            Utc(e, x => x.RegisteredUtc, x => x.ValidatedUtc);
            e.HasOne<SceneModel>().WithMany().HasForeignKey(x => x.SceneModelId).OnDelete(DeleteBehavior.NoAction);
            Actors(e, x => x.ValidatedByProfileId);
        });

        b.Entity<SceneNode>(e =>
        {
            e.ToTable("SceneNode", t => t.HasCheckConstraint("CK_SceneNode_Kind", $"[Kind] IN {In("position", "hotspot", "container", "decorative")}"));
            e.HasKey(x => new { x.SceneModelVersionId, x.NodeKey });
            e.Property(x => x.NodeKey).HasMaxLength(128).IsUnicode(false);
            e.Property(x => x.Kind).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.MainCode).HasMaxLength(8);
            e.Property(x => x.SubCode).HasMaxLength(8);
            e.Property(x => x.ParentNodeKey).HasMaxLength(128).IsUnicode(false);
            e.Property(x => x.Label).HasMaxLength(200).IsRequired();
            e.Property(x => x.PositionKind).HasMaxLength(16).IsUnicode(false);
            e.Property(x => x.Uom).HasMaxLength(16);
            e.Property(x => x.Category).HasMaxLength(32).IsUnicode(false);
            e.Property(x => x.ModesJson).HasMaxLength(200);
            e.Property(x => x.ProvenanceJson);
            e.Property(x => x.BoundsJson).HasMaxLength(400);
            e.HasOne<SceneModelVersion>().WithMany().HasForeignKey(x => x.SceneModelVersionId).OnDelete(DeleteBehavior.NoAction);
        });

        b.Entity<EquipmentSceneBinding>(e =>
        {
            e.ToTable("EquipmentSceneBinding", t => t.HasCheckConstraint("CK_SceneBinding_Status", $"[Status] IN {In("draft", "active", "superseded")}"));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.HasAlternateKey(x => new { x.Id, x.EquipmentId }).HasName("AK_SceneBinding_Id_Equipment");
            e.Property(x => x.Status).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.ValidationReportJson).IsRequired();
            Utc(e, x => x.CreatedUtc, x => x.ActivatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<Equipment>().WithMany().HasForeignKey(x => x.EquipmentId).OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SceneModelVersion>().WithMany().HasForeignKey(x => x.SceneModelVersionId).OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => x.EquipmentId).IsUnique().HasFilter("[Status] = 'active'").HasDatabaseName("UX_SceneBinding_OneActive");
            Actors(e, x => x.CreatedByProfileId, x => x.ActivatedByProfileId);
        });

        b.Entity<SceneBindingEntry>(e =>
        {
            e.ToTable("SceneBindingEntry", t =>
            {
                t.HasCheckConstraint("CK_SceneBindingEntry_Target", "([PartPositionId] IS NOT NULL AND [SubInstanceId] IS NULL) OR ([PartPositionId] IS NULL AND [SubInstanceId] IS NOT NULL)");
                t.HasCheckConstraint("CK_SceneBindingEntry_Source", $"[Source] IN {In("exactKey", "adminMapping", "noVisual")}");
                t.HasCheckConstraint("CK_SceneBindingEntry_NoVisual", "([Source] = 'noVisual' AND [NodeKey] IS NULL) OR ([Source] <> 'noVisual' AND [NodeKey] IS NOT NULL)");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.NodeKey).HasMaxLength(128).IsUnicode(false);
            e.Property(x => x.Source).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.Note).HasMaxLength(500);
            e.HasOne<EquipmentSceneBinding>().WithMany()
                .HasForeignKey(x => new { x.BindingId, x.EquipmentId }).HasPrincipalKey(s => new { s.Id, s.EquipmentId })
                .HasConstraintName("FK_SceneBindingEntry_Binding_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<PartPosition>().WithMany()
                .HasForeignKey(x => new { x.PartPositionId, x.EquipmentId }).HasPrincipalKey(p => new { p.Id, p.EquipmentId })
                .HasConstraintName("FK_SceneBindingEntry_PartPosition_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasOne<SubMechanismInstance>().WithMany()
                .HasForeignKey(x => new { x.SubInstanceId, x.EquipmentId }).HasPrincipalKey(s => new { s.Id, s.EquipmentId })
                .HasConstraintName("FK_SceneBindingEntry_SubInstance_Equipment").OnDelete(DeleteBehavior.NoAction);
            e.HasIndex(x => new { x.BindingId, x.NodeKey }).IsUnique().HasFilter("[NodeKey] IS NOT NULL");
            e.HasIndex(x => new { x.BindingId, x.PartPositionId }).IsUnique().HasFilter("[PartPositionId] IS NOT NULL");
        });

        // ---------------------------------------------------------------- Access matrix (s14.2)
        var toggleCells = string.Join(" OR ", AccessCeiling.ToggleableCells().Select(c => $"([RoleCode] = '{c.Role}' AND [FeatureKey] = '{c.Feature}')"));
        b.Entity<AccessPolicyVersion>(e =>
        {
            e.ToTable("AccessPolicyVersion", t =>
            {
                t.HasCheckConstraint("CK_AccessPolicyVersion_Single", "[Id] = 1");
                t.HasCheckConstraint("CK_AccessPolicyVersion_Version", "[Version] >= 1");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            Utc(e, x => x.UpdatedUtc);
            e.Property(x => x.RowVersion).IsRowVersion();
            Actors(e, x => x.UpdatedByProfileId);
        });
        b.Entity<AccessPolicyEntry>(e =>
        {
            e.ToTable("AccessPolicyEntry", t => t.HasCheckConstraint("CK_AccessPolicyEntry_Toggleable", toggleCells));
            e.HasKey(x => new { x.RoleCode, x.FeatureKey });
            e.Property(x => x.RoleCode).HasMaxLength(64).IsUnicode(false);
            e.Property(x => x.FeatureKey).HasMaxLength(64).IsUnicode(false);
            Utc(e, x => x.UpdatedUtc);
            Actors(e, x => x.UpdatedByProfileId);
        });
        b.Entity<AccessPolicyChange>(e =>
        {
            e.ToTable("AccessPolicyChange", t => t.HasCheckConstraint("CK_AccessPolicyChange_Toggleable", toggleCells));
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).UseIdentityColumn();
            e.Property(x => x.RoleCode).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.FeatureKey).HasMaxLength(64).IsUnicode(false).IsRequired();
            e.Property(x => x.Reason).HasMaxLength(500);
            Utc(e, x => x.OccurredUtc);
            e.HasIndex(x => new { x.RoleCode, x.FeatureKey, x.Id });
            Actors(e, x => x.ActorProfileId);
        });

        b.Entity<ReferenceImportBatch>(e =>
        {
            e.ToTable("ReferenceImportBatch", t =>
            {
                t.HasCheckConstraint("CK_ImportBatch_Kind", $"[Kind] IN {In("mechanisms", "equipmentTypes", "parameters", "sceneVersion", "fixtures", "drawings", "qcWorkbook", "rtgWorkbook")}");
                t.HasCheckConstraint("CK_ImportBatch_Outcome", $"[Outcome] IN {In("applied", "conflicts", "noChange", "refused")}");
            });
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).ValueGeneratedNever();
            e.Property(x => x.Kind).HasMaxLength(24).IsUnicode(false).IsRequired();
            e.Property(x => x.SourceName).HasMaxLength(400).IsRequired();
            e.Property(x => x.SourceSha256).HasMaxLength(64).IsUnicode(false).IsFixedLength().IsRequired();
            e.Property(x => x.Outcome).HasMaxLength(16).IsUnicode(false).IsRequired();
            e.Property(x => x.ReportJson).IsRequired();
            e.Property(x => x.RunBy).HasMaxLength(64).IsUnicode(false).IsRequired();
            Utc(e, x => x.StartedUtc, x => x.CompletedUtc);
            e.HasIndex(x => new { x.Kind, x.CompletedUtc });
        });
    }
}
