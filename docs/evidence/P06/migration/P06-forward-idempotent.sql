BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE SEQUENCE [eq].[JobNumber] START WITH 1 INCREMENT BY 1 NO CYCLE;
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[AccessPolicyChange] (
        [Id] bigint NOT NULL IDENTITY,
        [PolicyVersion] bigint NOT NULL,
        [RoleCode] varchar(64) NOT NULL,
        [FeatureKey] varchar(64) NOT NULL,
        [OldIsOn] bit NOT NULL,
        [NewIsOn] bit NOT NULL,
        [Reason] nvarchar(500) NULL,
        [ActorProfileId] uniqueidentifier NOT NULL,
        [OccurredUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_AccessPolicyChange] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_AccessPolicyChange_Toggleable] CHECK (([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.oneTimeJobs.add') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.masterList.manage') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'export.excel')),
        CONSTRAINT [FK_AccessPolicyChange_UserProfile_ActorProfileId] FOREIGN KEY ([ActorProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[AccessPolicyEntry] (
        [RoleCode] varchar(64) NOT NULL,
        [FeatureKey] varchar(64) NOT NULL,
        [IsOn] bit NOT NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        [UpdatedByProfileId] uniqueidentifier NULL,
        CONSTRAINT [PK_AccessPolicyEntry] PRIMARY KEY ([RoleCode], [FeatureKey]),
        CONSTRAINT [CK_AccessPolicyEntry_Toggleable] CHECK (([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.oneTimeJobs.add') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.masterList.manage') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'export.excel')),
        CONSTRAINT [FK_AccessPolicyEntry_UserProfile_UpdatedByProfileId] FOREIGN KEY ([UpdatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[AccessPolicyVersion] (
        [Id] int NOT NULL,
        [Version] bigint NOT NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        [UpdatedByProfileId] uniqueidentifier NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_AccessPolicyVersion] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_AccessPolicyVersion_Single] CHECK ([Id] = 1),
        CONSTRAINT [CK_AccessPolicyVersion_Version] CHECK ([Version] >= 1),
        CONSTRAINT [FK_AccessPolicyVersion_UserProfile_UpdatedByProfileId] FOREIGN KEY ([UpdatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[EqSettings] (
        [Id] int NOT NULL,
        [SparePartDueSoonDays] int NOT NULL,
        [FleetRefreshSeconds] int NOT NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        [UpdatedByProfileId] uniqueidentifier NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_EqSettings] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_EqSettings_DueSoon] CHECK ([SparePartDueSoonDays] BETWEEN 1 AND 365),
        CONSTRAINT [CK_EqSettings_Refresh] CHECK ([FleetRefreshSeconds] BETWEEN 15 AND 3600),
        CONSTRAINT [CK_EqSettings_Single] CHECK ([Id] = 1),
        CONSTRAINT [FK_EqSettings_UserProfile_UpdatedByProfileId] FOREIGN KEY ([UpdatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[EquipmentType] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(16) NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        [Origin] varchar(24) NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_EquipmentType] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_EquipmentType_Code] UNIQUE ([Code]),
        CONSTRAINT [CK_EquipmentType_Origin] CHECK ([Origin] IN ('referenceImport', 'admin'))
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[IdempotencyRecord] (
        [ActorProfileId] uniqueidentifier NOT NULL,
        [Key] uniqueidentifier NOT NULL,
        [Operation] varchar(64) NOT NULL,
        [TargetId] varchar(64) NULL,
        [RequestHash] char(64) NOT NULL,
        [ResponseStatus] int NOT NULL,
        [ResponseBodyJson] nvarchar(max) NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [ExpiresUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_IdempotencyRecord] PRIMARY KEY ([ActorProfileId], [Key]),
        CONSTRAINT [FK_IdempotencyRecord_UserProfile_ActorProfileId] FOREIGN KEY ([ActorProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[MainMechanismDefinition] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(8) NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [Description] nvarchar(2000) NULL,
        [SourceName] nvarchar(200) NULL,
        [IsActive] bit NOT NULL,
        [Origin] varchar(24) NOT NULL,
        [ImportedValuesHash] char(64) NULL,
        [SourceLine] int NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_MainMechanismDefinition] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_MainDef_Code] CHECK (LEN([Code]) = 2 AND [Code] NOT LIKE '%[^0-9]%' AND [Code] <> '10' AND [Code] <> '00'),
        CONSTRAINT [CK_MainDef_Origin] CHECK ([Origin] IN ('referenceImport', 'admin'))
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ReferenceImportBatch] (
        [Id] uniqueidentifier NOT NULL,
        [Kind] varchar(24) NOT NULL,
        [SourceName] nvarchar(400) NOT NULL,
        [SourceSha256] char(64) NOT NULL,
        [Outcome] varchar(16) NOT NULL,
        [ReportJson] nvarchar(max) NOT NULL,
        [StartedUtc] datetime2(3) NOT NULL,
        [CompletedUtc] datetime2(3) NOT NULL,
        [RunBy] varchar(64) NOT NULL,
        CONSTRAINT [PK_ReferenceImportBatch] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_ImportBatch_Kind] CHECK ([Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures')),
        CONSTRAINT [CK_ImportBatch_Outcome] CHECK ([Outcome] IN ('applied', 'conflicts', 'noChange', 'refused'))
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SparePartType] (
        [Id] uniqueidentifier NOT NULL,
        [Code] varchar(32) NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [DefaultExpectedLifeMonths] int NULL,
        [IsActive] bit NOT NULL,
        [SortOrder] int NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_SparePartType] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_SparePartType_Life] CHECK ([DefaultExpectedLifeMonths] IS NULL OR [DefaultExpectedLifeMonths] BETWEEN 1 AND 600)
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[EquipmentModel] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(64) NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [EquipmentTypeId] uniqueidentifier NOT NULL,
        [Description] nvarchar(4000) NULL,
        [Status] varchar(16) NOT NULL,
        [TemplateRevision] int NOT NULL,
        [Origin] varchar(24) NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_EquipmentModel] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_EquipmentModel_Origin] CHECK ([Origin] IN ('referenceImport', 'admin')),
        CONSTRAINT [CK_EquipmentModel_Revision] CHECK ([TemplateRevision] >= 0),
        CONSTRAINT [CK_EquipmentModel_Status] CHECK ([Status] IN ('draft', 'active', 'retired')),
        CONSTRAINT [FK_EquipmentModel_EquipmentType_EquipmentTypeId] FOREIGN KEY ([EquipmentTypeId]) REFERENCES [eq].[EquipmentType] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SubMechanismDefinition] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(8) NOT NULL,
        [MainDefinitionId] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NULL,
        [SourceName] nvarchar(200) NULL,
        [Description] nvarchar(2000) NULL,
        [SourceDescription] nvarchar(2000) NULL,
        [NameDecision] varchar(32) NOT NULL,
        [IsActive] bit NOT NULL,
        [IsReserved] bit NOT NULL,
        [Origin] varchar(24) NOT NULL,
        [ImportedValuesHash] char(64) NULL,
        [SourceLine] int NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_SubMechanismDefinition] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_SubDef_Id_Main] UNIQUE ([Id], [MainDefinitionId]),
        CONSTRAINT [CK_SubDef_Code] CHECK (LEN([Code]) = 3 AND [Code] NOT LIKE '%[^0-9]%'),
        CONSTRAINT [CK_SubDef_Named] CHECK ([IsReserved] = 1 OR [Name] IS NOT NULL),
        CONSTRAINT [CK_SubDef_NameDecision] CHECK ([NameDecision] IN ('preserve_source', 'user_confirmed_2026-10-21', 'admin_defined', 'admin_renamed')),
        CONSTRAINT [CK_SubDef_Origin] CHECK ([Origin] IN ('referenceImport', 'admin')),
        CONSTRAINT [CK_SubDef_Reserved] CHECK ([IsReserved] = 0 OR ([IsActive] = 0 AND [Name] IS NULL)),
        CONSTRAINT [FK_SubMechanismDefinition_MainMechanismDefinition_MainDefinitionId] FOREIGN KEY ([MainDefinitionId]) REFERENCES [eq].[MainMechanismDefinition] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterDefinition] (
        [Code] varchar(64) NOT NULL,
        [Label] nvarchar(200) NOT NULL,
        [Unit] nvarchar(32) NULL,
        [DataType] varchar(8) NOT NULL,
        [Stage1Use] varchar(16) NOT NULL,
        [SortOrder] int NOT NULL,
        [Origin] varchar(24) NOT NULL,
        [EquipmentModelId] uniqueidentifier NULL,
        [Condition] nvarchar(300) NULL,
        [MechanismCode] nvarchar(8) NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_ParameterDefinition] PRIMARY KEY ([Code]),
        CONSTRAINT [CK_ParameterDefinition_AdminScope] CHECK ([Origin] <> 'admin' OR [EquipmentModelId] IS NOT NULL),
        CONSTRAINT [CK_ParameterDefinition_DataType] CHECK ([DataType] IN ('number', 'text')),
        CONSTRAINT [CK_ParameterDefinition_Origin] CHECK ([Origin] IN ('referenceImport', 'componentReference', 'admin')),
        CONSTRAINT [CK_ParameterDefinition_Use] CHECK ([Stage1Use] IN ('major', 'technical')),
        CONSTRAINT [FK_ParameterDefinition_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterGroup] (
        [Code] varchar(64) NOT NULL,
        [EquipmentModelId] uniqueidentifier NOT NULL,
        [Title] nvarchar(200) NOT NULL,
        [SortOrder] int NOT NULL,
        [Origin] varchar(24) NOT NULL,
        CONSTRAINT [PK_ParameterGroup] PRIMARY KEY ([Code]),
        CONSTRAINT [FK_ParameterGroup_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SceneModel] (
        [Id] uniqueidentifier NOT NULL,
        [Code] varchar(64) NOT NULL,
        [EquipmentModelId] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        CONSTRAINT [PK_SceneModel] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SceneModel_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ModelApplicability] (
        [EquipmentModelId] uniqueidentifier NOT NULL,
        [SubDefinitionId] uniqueidentifier NOT NULL,
        [State] varchar(16) NOT NULL,
        [Note] nvarchar(2000) NULL,
        [SourceReference] nvarchar(300) NULL,
        [UpdatedByProfileId] uniqueidentifier NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_ModelApplicability] PRIMARY KEY ([EquipmentModelId], [SubDefinitionId]),
        CONSTRAINT [CK_ModelApplicability_State] CHECK ([State] IN ('applicable', 'notApplicable', 'unknown')),
        CONSTRAINT [FK_ModelApplicability_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id]),
        CONSTRAINT [FK_ModelApplicability_SubMechanismDefinition_SubDefinitionId] FOREIGN KEY ([SubDefinitionId]) REFERENCES [eq].[SubMechanismDefinition] ([Id]),
        CONSTRAINT [FK_ModelApplicability_UserProfile_UpdatedByProfileId] FOREIGN KEY ([UpdatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[PositionTemplate] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentModelId] uniqueidentifier NOT NULL,
        [SemanticKey] varchar(128) NOT NULL,
        [SubDefinitionId] uniqueidentifier NOT NULL,
        [DisplayName] nvarchar(200) NOT NULL,
        [PositionKind] varchar(16) NOT NULL,
        [Category] varchar(32) NULL,
        [DefaultUom] nvarchar(16) NOT NULL,
        [NominalQuantity] decimal(12,3) NULL,
        [SourceReferencesJson] nvarchar(4000) NOT NULL,
        [Status] varchar(16) NOT NULL,
        [SortOrder] int NOT NULL,
        [SparePartTypeId] uniqueidentifier NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_PositionTemplate] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_PositionTemplate_Kind] CHECK ([PositionKind] IN ('serialized', 'quantityLot')),
        CONSTRAINT [CK_PositionTemplate_NotContainer] CHECK ([SemanticKey] NOT LIKE 'container.%'),
        CONSTRAINT [CK_PositionTemplate_Serialized] CHECK ([PositionKind] <> 'serialized' OR [DefaultUom] = 'ea'),
        CONSTRAINT [CK_PositionTemplate_Status] CHECK ([Status] IN ('draft', 'confirmed', 'deactivated')),
        CONSTRAINT [FK_PositionTemplate_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id]),
        CONSTRAINT [FK_PositionTemplate_SparePartType_SparePartTypeId] FOREIGN KEY ([SparePartTypeId]) REFERENCES [eq].[SparePartType] ([Id]),
        CONSTRAINT [FK_PositionTemplate_SubMechanismDefinition_SubDefinitionId] FOREIGN KEY ([SubDefinitionId]) REFERENCES [eq].[SubMechanismDefinition] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterObservation] (
        [Id] uniqueidentifier NOT NULL,
        [ParameterCode] varchar(64) NOT NULL,
        [EquipmentModelId] uniqueidentifier NOT NULL,
        [NumericValue] decimal(18,4) NULL,
        [TextValue] nvarchar(1000) NULL,
        [Unit] nvarchar(32) NULL,
        [Condition] nvarchar(300) NULL,
        [DrawingNumber] nvarchar(64) NULL,
        [PdfPage] int NULL,
        [Verification] varchar(64) NOT NULL,
        [ObservationKey] char(64) NOT NULL,
        [ImportBatchId] uniqueidentifier NULL,
        [ObservedBy] varchar(24) NOT NULL,
        [ObservedByProfileId] uniqueidentifier NULL,
        [RecordedUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_ParameterObservation] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_ParameterObservation_By] CHECK ([ObservedBy] IN ('referenceImport', 'admin')),
        CONSTRAINT [CK_ParameterObservation_Value] CHECK (([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)),
        CONSTRAINT [FK_ParameterObservation_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id]),
        CONSTRAINT [FK_ParameterObservation_ParameterDefinition_ParameterCode] FOREIGN KEY ([ParameterCode]) REFERENCES [eq].[ParameterDefinition] ([Code]),
        CONSTRAINT [FK_ParameterObservation_ReferenceImportBatch_ImportBatchId] FOREIGN KEY ([ImportBatchId]) REFERENCES [eq].[ReferenceImportBatch] ([Id]),
        CONSTRAINT [FK_ParameterObservation_UserProfile_ObservedByProfileId] FOREIGN KEY ([ObservedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterGroupMember] (
        [GroupCode] varchar(64) NOT NULL,
        [ParameterCode] varchar(64) NOT NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_ParameterGroupMember] PRIMARY KEY ([GroupCode], [ParameterCode]),
        CONSTRAINT [FK_ParameterGroupMember_ParameterDefinition_ParameterCode] FOREIGN KEY ([ParameterCode]) REFERENCES [eq].[ParameterDefinition] ([Code]),
        CONSTRAINT [FK_ParameterGroupMember_ParameterGroup_GroupCode] FOREIGN KEY ([GroupCode]) REFERENCES [eq].[ParameterGroup] ([Code])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterGroupTarget] (
        [GroupCode] varchar(64) NOT NULL,
        [TargetType] varchar(8) NOT NULL,
        [TargetKey] varchar(128) NOT NULL,
        CONSTRAINT [PK_ParameterGroupTarget] PRIMARY KEY ([GroupCode], [TargetType], [TargetKey]),
        CONSTRAINT [CK_ParameterGroupTarget_Type] CHECK ([TargetType] IN ('area', 'node')),
        CONSTRAINT [FK_ParameterGroupTarget_ParameterGroup_GroupCode] FOREIGN KEY ([GroupCode]) REFERENCES [eq].[ParameterGroup] ([Code])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SceneModelVersion] (
        [Id] uniqueidentifier NOT NULL,
        [SceneModelId] uniqueidentifier NOT NULL,
        [Version] int NOT NULL,
        [ManifestRevision] int NULL,
        [Status] varchar(16) NOT NULL,
        [ManifestSha256] char(64) NOT NULL,
        [AssetSha256] char(64) NULL,
        [AssetBytes] bigint NULL,
        [GeneratorJson] nvarchar(2000) NULL,
        [Units] varchar(8) NOT NULL,
        [BoundsJson] nvarchar(400) NULL,
        [TriangleCount] int NULL,
        [ValidationReportJson] nvarchar(max) NOT NULL,
        [SourcePath] nvarchar(400) NOT NULL,
        [RegisteredUtc] datetime2(3) NOT NULL,
        [ValidatedUtc] datetime2(3) NULL,
        [ValidatedByProfileId] uniqueidentifier NULL,
        CONSTRAINT [PK_SceneModelVersion] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_SceneModelVersion_Status] CHECK ([Status] IN ('draft', 'validated', 'active', 'retired')),
        CONSTRAINT [FK_SceneModelVersion_SceneModel_SceneModelId] FOREIGN KEY ([SceneModelId]) REFERENCES [eq].[SceneModel] ([Id]),
        CONSTRAINT [FK_SceneModelVersion_UserProfile_ValidatedByProfileId] FOREIGN KEY ([ValidatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterObservationSource] (
        [ObservationId] uniqueidentifier NOT NULL,
        [Ordinal] int NOT NULL,
        [DocumentNumber] nvarchar(64) NOT NULL,
        [PdfPage] int NULL,
        [Locator] nvarchar(100) NULL,
        CONSTRAINT [PK_ParameterObservationSource] PRIMARY KEY ([ObservationId], [Ordinal]),
        CONSTRAINT [FK_ParameterObservationSource_ParameterObservation_ObservationId] FOREIGN KEY ([ObservationId]) REFERENCES [eq].[ParameterObservation] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ParameterValue] (
        [Id] uniqueidentifier NOT NULL,
        [ParameterCode] varchar(64) NOT NULL,
        [ScopeType] varchar(16) NOT NULL,
        [ScopeId] uniqueidentifier NOT NULL,
        [NumericValue] decimal(18,4) NULL,
        [TextValue] nvarchar(1000) NULL,
        [Unit] nvarchar(32) NULL,
        [Condition] nvarchar(300) NULL,
        [Basis] varchar(24) NOT NULL,
        [SelectedObservationId] uniqueidentifier NULL,
        [Reason] nvarchar(500) NOT NULL,
        [SourceNote] nvarchar(300) NULL,
        [DecidedByProfileId] uniqueidentifier NOT NULL,
        [DecidedUtc] datetime2(3) NOT NULL,
        [IsCurrent] bit NOT NULL,
        [SupersededByValueId] uniqueidentifier NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_ParameterValue] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_ParameterValue_Basis] CHECK ([Basis] IN ('resolvedConflict', 'adminEntered', 'equipmentOverride')),
        CONSTRAINT [CK_ParameterValue_Scope] CHECK ([ScopeType] IN ('equipmentModel', 'equipment')),
        CONSTRAINT [CK_ParameterValue_Value] CHECK (([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)),
        CONSTRAINT [FK_ParameterValue_ParameterDefinition_ParameterCode] FOREIGN KEY ([ParameterCode]) REFERENCES [eq].[ParameterDefinition] ([Code]),
        CONSTRAINT [FK_ParameterValue_ParameterObservation_SelectedObservationId] FOREIGN KEY ([SelectedObservationId]) REFERENCES [eq].[ParameterObservation] ([Id]),
        CONSTRAINT [FK_ParameterValue_UserProfile_DecidedByProfileId] FOREIGN KEY ([DecidedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SceneNode] (
        [SceneModelVersionId] uniqueidentifier NOT NULL,
        [NodeKey] varchar(128) NOT NULL,
        [Kind] varchar(16) NOT NULL,
        [MainCode] nvarchar(8) NULL,
        [SubCode] nvarchar(8) NULL,
        [ParentNodeKey] varchar(128) NULL,
        [Label] nvarchar(200) NOT NULL,
        [Pickable] bit NOT NULL,
        [PickPriority] int NULL,
        [PositionKind] varchar(16) NULL,
        [Uom] nvarchar(16) NULL,
        [Category] varchar(32) NULL,
        [ModesJson] nvarchar(200) NULL,
        [ProvenanceJson] nvarchar(max) NULL,
        [BoundsJson] nvarchar(400) NULL,
        [SortOrder] int NOT NULL,
        CONSTRAINT [PK_SceneNode] PRIMARY KEY ([SceneModelVersionId], [NodeKey]),
        CONSTRAINT [CK_SceneNode_Kind] CHECK ([Kind] IN ('position', 'hotspot', 'container', 'decorative')),
        CONSTRAINT [FK_SceneNode_SceneModelVersion_SceneModelVersionId] FOREIGN KEY ([SceneModelVersionId]) REFERENCES [eq].[SceneModelVersion] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[Equipment] (
        [Id] uniqueidentifier NOT NULL,
        [Code] nvarchar(32) NOT NULL,
        [NormalizedCode] nvarchar(32) NOT NULL,
        [Name] nvarchar(200) NULL,
        [EquipmentTypeId] uniqueidentifier NOT NULL,
        [EquipmentModelId] uniqueidentifier NULL,
        [ModelAssociationState] varchar(16) NOT NULL,
        [ModelAssociationNote] nvarchar(500) NULL,
        [ModelAssociatedByProfileId] uniqueidentifier NULL,
        [ModelAssociatedUtc] datetime2(3) NULL,
        [Lifecycle] varchar(16) NOT NULL,
        [RetiredUtc] datetime2(3) NULL,
        [RetiredByProfileId] uniqueidentifier NULL,
        [RetiredReason] nvarchar(500) NULL,
        [SerialNumber] nvarchar(100) NULL,
        [Manufacturer] nvarchar(200) NULL,
        [CommissionedOn] date NULL,
        [CurrentStatus] varchar(16) NOT NULL,
        [CurrentStatusChangeId] uniqueidentifier NULL,
        [CurrentStatusSinceUtc] datetime2(3) NOT NULL,
        [LastActivityUtc] datetime2(3) NOT NULL,
        [DataOrigin] varchar(24) NOT NULL,
        [CreatedByProfileId] uniqueidentifier NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_Equipment] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_Equipment_Lifecycle] CHECK ([Lifecycle] IN ('active', 'retired')),
        CONSTRAINT [CK_Equipment_ModelAssociation] CHECK (([ModelAssociationState] = 'unassigned' AND [EquipmentModelId] IS NULL) OR ([ModelAssociationState] = 'verified' AND [EquipmentModelId] IS NOT NULL)),
        CONSTRAINT [CK_Equipment_NormalizedCode] CHECK ([NormalizedCode] = UPPER(LTRIM(RTRIM([Code])))),
        CONSTRAINT [CK_Equipment_Origin] CHECK ([DataOrigin] IN ('admin', 'referenceImport', 'developmentFixture')),
        CONSTRAINT [CK_Equipment_Retired] CHECK ([Lifecycle] = 'active' OR ([RetiredUtc] IS NOT NULL AND [RetiredReason] IS NOT NULL)),
        CONSTRAINT [CK_Equipment_Status] CHECK ([CurrentStatus] IN ('readyForOps', 'isolated')),
        CONSTRAINT [FK_Equipment_EquipmentModel_EquipmentModelId] FOREIGN KEY ([EquipmentModelId]) REFERENCES [eq].[EquipmentModel] ([Id]),
        CONSTRAINT [FK_Equipment_EquipmentType_EquipmentTypeId] FOREIGN KEY ([EquipmentTypeId]) REFERENCES [eq].[EquipmentType] ([Id]),
        CONSTRAINT [FK_Equipment_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_Equipment_UserProfile_ModelAssociatedByProfileId] FOREIGN KEY ([ModelAssociatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_Equipment_UserProfile_RetiredByProfileId] FOREIGN KEY ([RetiredByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[EquipmentSceneBinding] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [SceneModelVersionId] uniqueidentifier NOT NULL,
        [Status] varchar(16) NOT NULL,
        [ValidationReportJson] nvarchar(max) NOT NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [CreatedByProfileId] uniqueidentifier NULL,
        [ActivatedByProfileId] uniqueidentifier NULL,
        [ActivatedUtc] datetime2(3) NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_EquipmentSceneBinding] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_SceneBinding_Id_Equipment] UNIQUE ([Id], [EquipmentId]),
        CONSTRAINT [CK_SceneBinding_Status] CHECK ([Status] IN ('draft', 'active', 'superseded')),
        CONSTRAINT [FK_EquipmentSceneBinding_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_EquipmentSceneBinding_SceneModelVersion_SceneModelVersionId] FOREIGN KEY ([SceneModelVersionId]) REFERENCES [eq].[SceneModelVersion] ([Id]),
        CONSTRAINT [FK_EquipmentSceneBinding_UserProfile_ActivatedByProfileId] FOREIGN KEY ([ActivatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_EquipmentSceneBinding_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[MainMechanismInstance] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [MainDefinitionId] uniqueidentifier NOT NULL,
        [State] varchar(16) NOT NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [CreatedByProfileId] uniqueidentifier NULL,
        CONSTRAINT [PK_MainMechanismInstance] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_MainInstance_Id_Equipment] UNIQUE ([Id], [EquipmentId]),
        CONSTRAINT [AK_MainInstance_Id_Equipment_Def] UNIQUE ([Id], [EquipmentId], [MainDefinitionId]),
        CONSTRAINT [CK_MainInstance_State] CHECK ([State] IN ('active', 'deactivated')),
        CONSTRAINT [FK_MainMechanismInstance_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_MainMechanismInstance_MainMechanismDefinition_MainDefinitionId] FOREIGN KEY ([MainDefinitionId]) REFERENCES [eq].[MainMechanismDefinition] ([Id]),
        CONSTRAINT [FK_MainMechanismInstance_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SubMechanismInstance] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [MainInstanceId] uniqueidentifier NOT NULL,
        [MainDefinitionId] uniqueidentifier NOT NULL,
        [SubDefinitionId] uniqueidentifier NOT NULL,
        [State] varchar(16) NOT NULL,
        [InstantiatedFromTemplateRevision] int NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [CreatedByProfileId] uniqueidentifier NULL,
        CONSTRAINT [PK_SubMechanismInstance] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_SubInstance_Id_Equipment] UNIQUE ([Id], [EquipmentId]),
        CONSTRAINT [AK_SubInstance_Id_Equipment_Main] UNIQUE ([Id], [EquipmentId], [MainInstanceId]),
        CONSTRAINT [CK_SubInstance_State] CHECK ([State] IN ('active', 'deactivated')),
        CONSTRAINT [FK_SubInstance_MainInstance_Chain] FOREIGN KEY ([MainInstanceId], [EquipmentId], [MainDefinitionId]) REFERENCES [eq].[MainMechanismInstance] ([Id], [EquipmentId], [MainDefinitionId]),
        CONSTRAINT [FK_SubInstance_SubDefinition_Parent] FOREIGN KEY ([SubDefinitionId], [MainDefinitionId]) REFERENCES [eq].[SubMechanismDefinition] ([Id], [MainDefinitionId]),
        CONSTRAINT [FK_SubMechanismInstance_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_SubMechanismInstance_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[PartPosition] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [MainInstanceId] uniqueidentifier NOT NULL,
        [SubInstanceId] uniqueidentifier NOT NULL,
        [SemanticKey] varchar(128) NOT NULL,
        [DisplayName] nvarchar(200) NOT NULL,
        [PositionKind] varchar(16) NOT NULL,
        [Category] varchar(32) NULL,
        [Uom] nvarchar(16) NOT NULL,
        [NominalQuantity] decimal(12,3) NULL,
        [PositionTemplateId] uniqueidentifier NULL,
        [State] varchar(16) NOT NULL,
        [ConfirmedByProfileId] uniqueidentifier NULL,
        [ConfirmedUtc] datetime2(3) NULL,
        [LastEventSequence] int NOT NULL,
        [SourceReferencesJson] nvarchar(4000) NOT NULL,
        [IsMajorSparePart] bit NOT NULL,
        [SparePartTypeId] uniqueidentifier NULL,
        [ExpectedLifeMonthsOverride] int NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [CreatedByProfileId] uniqueidentifier NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_PartPosition] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_PartPosition_Chain] UNIQUE ([Id], [EquipmentId], [SubInstanceId], [MainInstanceId]),
        CONSTRAINT [AK_PartPosition_Id_Equipment] UNIQUE ([Id], [EquipmentId]),
        CONSTRAINT [CK_PartPosition_Confirmed] CHECK ([State] = 'draft' OR [ConfirmedUtc] IS NOT NULL),
        CONSTRAINT [CK_PartPosition_Kind] CHECK ([PositionKind] IN ('serialized', 'quantityLot')),
        CONSTRAINT [CK_PartPosition_Life] CHECK ([ExpectedLifeMonthsOverride] IS NULL OR [ExpectedLifeMonthsOverride] BETWEEN 1 AND 600),
        CONSTRAINT [CK_PartPosition_NotContainer] CHECK ([SemanticKey] NOT LIKE 'container.%'),
        CONSTRAINT [CK_PartPosition_Serialized] CHECK ([PositionKind] <> 'serialized' OR ([Uom] = 'ea' AND ([NominalQuantity] IS NULL OR [NominalQuantity] = 1))),
        CONSTRAINT [CK_PartPosition_SparePart] CHECK ([IsMajorSparePart] = 0 OR [SparePartTypeId] IS NOT NULL),
        CONSTRAINT [CK_PartPosition_State] CHECK ([State] IN ('draft', 'active', 'deactivated')),
        CONSTRAINT [FK_PartPosition_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_PartPosition_PositionTemplate_PositionTemplateId] FOREIGN KEY ([PositionTemplateId]) REFERENCES [eq].[PositionTemplate] ([Id]),
        CONSTRAINT [FK_PartPosition_SparePartType_SparePartTypeId] FOREIGN KEY ([SparePartTypeId]) REFERENCES [eq].[SparePartType] ([Id]),
        CONSTRAINT [FK_PartPosition_SubInstance_Chain] FOREIGN KEY ([SubInstanceId], [EquipmentId], [MainInstanceId]) REFERENCES [eq].[SubMechanismInstance] ([Id], [EquipmentId], [MainInstanceId]),
        CONSTRAINT [FK_PartPosition_UserProfile_ConfirmedByProfileId] FOREIGN KEY ([ConfirmedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_PartPosition_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[Job] (
        [Id] uniqueidentifier NOT NULL,
        [Number] varchar(20) NOT NULL,
        [EquipmentId] uniqueidentifier NULL,
        [EquipmentTypeCode] nvarchar(16) NULL,
        [TargetLevel] varchar(16) NOT NULL,
        [MainInstanceId] uniqueidentifier NULL,
        [SubInstanceId] uniqueidentifier NULL,
        [PartPositionId] uniqueidentifier NULL,
        [Kind] varchar(16) NOT NULL,
        [Title] nvarchar(200) NOT NULL,
        [Description] nvarchar(4000) NULL,
        [Priority] varchar(16) NULL,
        [PlannedOn] date NULL,
        [ResponsiblePerson] nvarchar(200) NULL,
        [WorkStatus] varchar(16) NOT NULL,
        [CompletedOn] date NULL,
        [CompletionNote] nvarchar(4000) NULL,
        [CompletedUtc] datetime2(3) NULL,
        [CompletedByProfileId] uniqueidentifier NULL,
        [ProgressPercent] int NULL,
        [ProgressUpdatedOn] date NULL,
        [ProgressNote] nvarchar(2000) NULL,
        [IsCancelled] bit NOT NULL,
        [CancelledUtc] datetime2(3) NULL,
        [CancelledByProfileId] uniqueidentifier NULL,
        [CancellationReason] nvarchar(500) NULL,
        [ShowOnDashboard] bit NOT NULL DEFAULT CAST(1 AS bit),
        [DisplayChangedUtc] datetime2(3) NULL,
        [DisplayChangedByProfileId] uniqueidentifier NULL,
        [CreatedByProfileId] uniqueidentifier NOT NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        [ReopenCount] int NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_Job] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_Job_Cancel] CHECK ([IsCancelled] = 0 OR ([CancelledUtc] IS NOT NULL AND [CancellationReason] IS NOT NULL AND [WorkStatus] <> 'completed')),
        CONSTRAINT [CK_Job_Completed] CHECK ([WorkStatus] <> 'completed' OR ([CompletedOn] IS NOT NULL AND [CompletedUtc] IS NOT NULL AND [CompletedByProfileId] IS NOT NULL)),
        CONSTRAINT [CK_Job_Kind] CHECK ([Kind] IN ('repair', 'replacement', 'project')),
        CONSTRAINT [CK_Job_Priority] CHECK ([Priority] IS NULL OR [Priority] IN ('low', 'normal', 'high')),
        CONSTRAINT [CK_Job_Progress] CHECK ([ProgressPercent] IS NULL OR [ProgressPercent] BETWEEN 0 AND 100),
        CONSTRAINT [CK_Job_Scope] CHECK (([EquipmentId] IS NOT NULL AND [EquipmentTypeCode] IS NULL) OR ([EquipmentId] IS NULL AND [EquipmentTypeCode] IS NOT NULL)),
        CONSTRAINT [CK_Job_Target] CHECK (([TargetLevel] = 'equipment' AND [MainInstanceId] IS NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'main' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'sub' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'part' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NOT NULL)),
        CONSTRAINT [CK_Job_TypeScopeTarget] CHECK ([EquipmentId] IS NOT NULL OR ([TargetLevel] = 'equipment')),
        CONSTRAINT [CK_Job_WorkStatus] CHECK ([WorkStatus] IN ('pending', 'current', 'completed')),
        CONSTRAINT [FK_Job_EquipmentType_EquipmentTypeCode] FOREIGN KEY ([EquipmentTypeCode]) REFERENCES [eq].[EquipmentType] ([Code]),
        CONSTRAINT [FK_Job_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_Job_MainInstance_Equipment] FOREIGN KEY ([MainInstanceId], [EquipmentId]) REFERENCES [eq].[MainMechanismInstance] ([Id], [EquipmentId]),
        CONSTRAINT [FK_Job_PartPosition_Chain] FOREIGN KEY ([PartPositionId], [EquipmentId], [SubInstanceId], [MainInstanceId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId], [SubInstanceId], [MainInstanceId]),
        CONSTRAINT [FK_Job_SubInstance_Chain] FOREIGN KEY ([SubInstanceId], [EquipmentId], [MainInstanceId]) REFERENCES [eq].[SubMechanismInstance] ([Id], [EquipmentId], [MainInstanceId]),
        CONSTRAINT [FK_Job_UserProfile_CancelledByProfileId] FOREIGN KEY ([CancelledByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_Job_UserProfile_CompletedByProfileId] FOREIGN KEY ([CompletedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_Job_UserProfile_CreatedByProfileId] FOREIGN KEY ([CreatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_Job_UserProfile_DisplayChangedByProfileId] FOREIGN KEY ([DisplayChangedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SceneBindingEntry] (
        [Id] uniqueidentifier NOT NULL,
        [BindingId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [NodeKey] varchar(128) NULL,
        [PartPositionId] uniqueidentifier NULL,
        [SubInstanceId] uniqueidentifier NULL,
        [Source] varchar(16) NOT NULL,
        [Note] nvarchar(500) NULL,
        CONSTRAINT [PK_SceneBindingEntry] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_SceneBindingEntry_NoVisual] CHECK (([Source] = 'noVisual' AND [NodeKey] IS NULL) OR ([Source] <> 'noVisual' AND [NodeKey] IS NOT NULL)),
        CONSTRAINT [CK_SceneBindingEntry_Source] CHECK ([Source] IN ('exactKey', 'adminMapping', 'noVisual')),
        CONSTRAINT [CK_SceneBindingEntry_Target] CHECK (([PartPositionId] IS NOT NULL AND [SubInstanceId] IS NULL) OR ([PartPositionId] IS NULL AND [SubInstanceId] IS NOT NULL)),
        CONSTRAINT [FK_SceneBindingEntry_Binding_Equipment] FOREIGN KEY ([BindingId], [EquipmentId]) REFERENCES [eq].[EquipmentSceneBinding] ([Id], [EquipmentId]),
        CONSTRAINT [FK_SceneBindingEntry_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId]),
        CONSTRAINT [FK_SceneBindingEntry_SubInstance_Equipment] FOREIGN KEY ([SubInstanceId], [EquipmentId]) REFERENCES [eq].[SubMechanismInstance] ([Id], [EquipmentId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[JobCorrection] (
        [Id] uniqueidentifier NOT NULL,
        [JobId] uniqueidentifier NOT NULL,
        [Number] int NOT NULL,
        [Reason] nvarchar(500) NOT NULL,
        [ActorProfileId] uniqueidentifier NOT NULL,
        [OccurredUtc] datetime2(3) NOT NULL,
        [ItemsJson] nvarchar(max) NOT NULL,
        CONSTRAINT [PK_JobCorrection] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_JobCorrection_Job_JobId] FOREIGN KEY ([JobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_JobCorrection_UserProfile_ActorProfileId] FOREIGN KEY ([ActorProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[JobStatusEvent] (
        [Id] uniqueidentifier NOT NULL,
        [JobId] uniqueidentifier NOT NULL,
        [Kind] varchar(24) NOT NULL,
        [FromStatus] varchar(16) NULL,
        [ToStatus] varchar(16) NULL,
        [Reason] nvarchar(2000) NULL,
        [BusinessDate] date NULL,
        [Percent] int NULL,
        [PreviousPercent] int NULL,
        [ActorProfileId] uniqueidentifier NOT NULL,
        [OccurredUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_JobStatusEvent] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_JobStatusEvent_Job_JobId] FOREIGN KEY ([JobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_JobStatusEvent_UserProfile_ActorProfileId] FOREIGN KEY ([ActorProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[OperationalStatusChange] (
        [Id] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [Sequence] int NOT NULL,
        [Status] varchar(16) NOT NULL,
        [PreviousStatus] varchar(16) NULL,
        [PreviousChangeId] uniqueidentifier NULL,
        [Reason] nvarchar(500) NULL,
        [RelatedJobId] uniqueidentifier NULL,
        [Kind] varchar(16) NOT NULL,
        [EffectiveUtc] datetime2(3) NOT NULL,
        [RecordedByProfileId] uniqueidentifier NULL,
        CONSTRAINT [PK_OperationalStatusChange] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_StatusChange_Id_Equipment] UNIQUE ([Id], [EquipmentId]),
        CONSTRAINT [CK_StatusChange_Init] CHECK (([Kind] = 'initialization' AND [PreviousStatus] IS NULL AND [PreviousChangeId] IS NULL) OR ([Kind] = 'change' AND [PreviousStatus] IS NOT NULL AND [PreviousChangeId] IS NOT NULL)),
        CONSTRAINT [CK_StatusChange_IsolatedReason] CHECK ([Status] <> 'isolated' OR [Reason] IS NOT NULL),
        CONSTRAINT [CK_StatusChange_Kind] CHECK ([Kind] IN ('initialization', 'change')),
        CONSTRAINT [CK_StatusChange_Previous] CHECK ([PreviousStatus] IS NULL OR [PreviousStatus] IN ('readyForOps', 'isolated')),
        CONSTRAINT [CK_StatusChange_Sequence] CHECK ([Sequence] >= 1),
        CONSTRAINT [CK_StatusChange_Status] CHECK ([Status] IN ('readyForOps', 'isolated')),
        CONSTRAINT [FK_OperationalStatusChange_Equipment_EquipmentId] FOREIGN KEY ([EquipmentId]) REFERENCES [eq].[Equipment] ([Id]),
        CONSTRAINT [FK_OperationalStatusChange_Job_RelatedJobId] FOREIGN KEY ([RelatedJobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_OperationalStatusChange_UserProfile_RecordedByProfileId] FOREIGN KEY ([RecordedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SparePartConditionHistory] (
        [Id] uniqueidentifier NOT NULL,
        [PartPositionId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [Revision] int NOT NULL,
        [Source] varchar(24) NOT NULL,
        [BeforeJson] nvarchar(max) NULL,
        [AfterJson] nvarchar(max) NULL,
        [JobId] uniqueidentifier NULL,
        [ReplacementLineId] uniqueidentifier NULL,
        [InstallationEventId] uniqueidentifier NULL,
        [JobCorrectionId] uniqueidentifier NULL,
        [Reason] nvarchar(500) NULL,
        [ActorProfileId] uniqueidentifier NULL,
        [OccurredUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_SparePartConditionHistory] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_SparePartConditionHistory_JobCorrection_JobCorrectionId] FOREIGN KEY ([JobCorrectionId]) REFERENCES [eq].[JobCorrection] ([Id]),
        CONSTRAINT [FK_SparePartConditionHistory_Job_JobId] FOREIGN KEY ([JobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_SparePartConditionHistory_UserProfile_ActorProfileId] FOREIGN KEY ([ActorProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_SparePartHistory_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[Installation] (
        [Id] uniqueidentifier NOT NULL,
        [PartPositionId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [PositionKind] varchar(16) NOT NULL,
        [ItemDescription] nvarchar(500) NOT NULL,
        [Manufacturer] nvarchar(200) NULL,
        [ModelOrPartNumber] nvarchar(200) NULL,
        [SerialNumber] nvarchar(100) NULL,
        [InstalledQuantity] decimal(12,3) NOT NULL,
        [Uom] nvarchar(16) NOT NULL,
        [RemainingQuantity] decimal(12,3) NOT NULL,
        [InstalledOn] date NULL,
        [InstalledByEventId] uniqueidentifier NULL,
        [State] varchar(16) NOT NULL,
        [ClosedByEventId] uniqueidentifier NULL,
        [ClosedOn] date NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_Installation] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_Installation_Kind] CHECK ([PositionKind] IN ('serialized', 'quantityLot')),
        CONSTRAINT [CK_Installation_Quantity] CHECK ([InstalledQuantity] > 0 AND [RemainingQuantity] >= 0 AND [RemainingQuantity] <= [InstalledQuantity]),
        CONSTRAINT [CK_Installation_Serialized] CHECK ([PositionKind] <> 'serialized' OR ([InstalledQuantity] = 1 AND [Uom] = 'ea')),
        CONSTRAINT [CK_Installation_State] CHECK ([State] IN ('open', 'closed', 'voided')),
        CONSTRAINT [FK_Installation_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[SparePartCondition] (
        [PartPositionId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [Condition] varchar(16) NULL,
        [ReplacedOn] date NULL,
        [ReplacedPartial] bit NOT NULL,
        [Brand] nvarchar(200) NULL,
        [ModelOrPartNumber] nvarchar(200) NULL,
        [SerialNumber] nvarchar(100) NULL,
        [ItemDescription] nvarchar(500) NULL,
        [Remarks] nvarchar(2000) NULL,
        [CurrentInstallationId] uniqueidentifier NULL,
        [LastSource] varchar(24) NOT NULL,
        [LastJobId] uniqueidentifier NULL,
        [LastReplacementLineId] uniqueidentifier NULL,
        [Revision] int NOT NULL,
        [UpdatedUtc] datetime2(3) NOT NULL,
        [UpdatedByProfileId] uniqueidentifier NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_SparePartCondition] PRIMARY KEY ([PartPositionId]),
        CONSTRAINT [CK_SparePartCondition_Condition] CHECK ([Condition] IS NULL OR [Condition] IN ('original', 'replaced')),
        CONSTRAINT [CK_SparePartCondition_Dates] CHECK (([Condition] IS NULL) OR ([Condition] = 'replaced' AND [ReplacedOn] IS NOT NULL) OR ([Condition] = 'original' AND [ReplacedOn] IS NULL)),
        CONSTRAINT [FK_SparePartCondition_Installation_CurrentInstallationId] FOREIGN KEY ([CurrentInstallationId]) REFERENCES [eq].[Installation] ([Id]),
        CONSTRAINT [FK_SparePartCondition_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId]),
        CONSTRAINT [FK_SparePartCondition_UserProfile_UpdatedByProfileId] FOREIGN KEY ([UpdatedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[InstallationEvent] (
        [Id] uniqueidentifier NOT NULL,
        [PartPositionId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [Sequence] int NOT NULL,
        [Kind] varchar(24) NOT NULL,
        [ReplacementLineId] uniqueidentifier NULL,
        [SparePartEntryId] uniqueidentifier NULL,
        [BusinessDate] date NULL,
        [RemovedInstallationId] uniqueidentifier NULL,
        [RemovedQuantity] decimal(12,3) NULL,
        [RemovedItemKnown] bit NOT NULL,
        [RemovedItemDescription] nvarchar(500) NULL,
        [RemovedItemSerial] nvarchar(100) NULL,
        [InstalledInstallationId] uniqueidentifier NULL,
        [RecordedUtc] datetime2(3) NOT NULL,
        [RecordedByProfileId] uniqueidentifier NULL,
        [VoidedByCorrectionId] uniqueidentifier NULL,
        [VoidedUtc] datetime2(3) NULL,
        CONSTRAINT [PK_InstallationEvent] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_InstallationEvent_Kind] CHECK ([Kind] IN ('replacement', 'baselineRecorded', 'conditionReplacement')),
        CONSTRAINT [CK_InstallationEvent_Line] CHECK (([Kind] = 'replacement' AND [ReplacementLineId] IS NOT NULL) OR ([Kind] <> 'replacement' AND [ReplacementLineId] IS NULL)),
        CONSTRAINT [CK_InstallationEvent_Sequence] CHECK ([Sequence] >= 1),
        CONSTRAINT [FK_InstallationEvent_InstalledInstallation] FOREIGN KEY ([InstalledInstallationId]) REFERENCES [eq].[Installation] ([Id]),
        CONSTRAINT [FK_InstallationEvent_JobCorrection_VoidedByCorrectionId] FOREIGN KEY ([VoidedByCorrectionId]) REFERENCES [eq].[JobCorrection] ([Id]),
        CONSTRAINT [FK_InstallationEvent_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId]),
        CONSTRAINT [FK_InstallationEvent_RemovedInstallation] FOREIGN KEY ([RemovedInstallationId]) REFERENCES [eq].[Installation] ([Id]),
        CONSTRAINT [FK_InstallationEvent_SparePartConditionHistory_SparePartEntryId] FOREIGN KEY ([SparePartEntryId]) REFERENCES [eq].[SparePartConditionHistory] ([Id]),
        CONSTRAINT [FK_InstallationEvent_UserProfile_RecordedByProfileId] FOREIGN KEY ([RecordedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE TABLE [eq].[ReplacementLine] (
        [Id] uniqueidentifier NOT NULL,
        [JobId] uniqueidentifier NOT NULL,
        [EquipmentId] uniqueidentifier NOT NULL,
        [PartPositionId] uniqueidentifier NOT NULL,
        [Mode] varchar(16) NOT NULL,
        [ExpectedCurrentInstallationId] uniqueidentifier NULL,
        [RemovedQuantity] decimal(12,3) NULL,
        [RemovedItemKnown] bit NOT NULL,
        [RemovedItemDescription] nvarchar(500) NULL,
        [RemovedItemSerial] nvarchar(100) NULL,
        [ItemDescription] nvarchar(500) NOT NULL,
        [Manufacturer] nvarchar(200) NULL,
        [ModelOrPartNumber] nvarchar(200) NULL,
        [SerialNumber] nvarchar(100) NULL,
        [Quantity] decimal(12,3) NOT NULL,
        [Uom] nvarchar(16) NOT NULL,
        [ReplacedOn] date NOT NULL,
        [Note] nvarchar(2000) NULL,
        [ConditionRemarks] nvarchar(2000) NULL,
        [State] varchar(16) NOT NULL,
        [InstallationEventId] uniqueidentifier NULL,
        [CommittedUtc] datetime2(3) NOT NULL,
        [RowVersion] rowversion NOT NULL,
        CONSTRAINT [PK_ReplacementLine] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_ReplacementLine_Mode] CHECK ([Mode] IN ('full', 'partial')),
        CONSTRAINT [CK_ReplacementLine_Quantity] CHECK ([Quantity] > 0),
        CONSTRAINT [CK_ReplacementLine_State] CHECK ([State] IN ('committed', 'voided')),
        CONSTRAINT [FK_ReplacementLine_InstallationEvent_InstallationEventId] FOREIGN KEY ([InstallationEventId]) REFERENCES [eq].[InstallationEvent] ([Id]),
        CONSTRAINT [FK_ReplacementLine_Job_JobId] FOREIGN KEY ([JobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_ReplacementLine_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId]) REFERENCES [eq].[PartPosition] ([Id], [EquipmentId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_AuditEntry_EquipmentId_Id] ON [eq].[AuditEntry] ([EquipmentId], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_AccessPolicyChange_ActorProfileId] ON [eq].[AccessPolicyChange] ([ActorProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_AccessPolicyChange_RoleCode_FeatureKey_Id] ON [eq].[AccessPolicyChange] ([RoleCode], [FeatureKey], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_AccessPolicyEntry_UpdatedByProfileId] ON [eq].[AccessPolicyEntry] ([UpdatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_AccessPolicyVersion_UpdatedByProfileId] ON [eq].[AccessPolicyVersion] ([UpdatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_EqSettings_UpdatedByProfileId] ON [eq].[EqSettings] ([UpdatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_CreatedByProfileId] ON [eq].[Equipment] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_CurrentStatusChangeId_Id] ON [eq].[Equipment] ([CurrentStatusChangeId], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_EquipmentModelId] ON [eq].[Equipment] ([EquipmentModelId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_EquipmentTypeId_Lifecycle] ON [eq].[Equipment] ([EquipmentTypeId], [Lifecycle]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_ModelAssociatedByProfileId] ON [eq].[Equipment] ([ModelAssociatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Equipment_NormalizedCode] ON [eq].[Equipment] ([NormalizedCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Equipment_RetiredByProfileId] ON [eq].[Equipment] ([RetiredByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_EquipmentModel_Code] ON [eq].[EquipmentModel] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_EquipmentModel_EquipmentTypeId] ON [eq].[EquipmentModel] ([EquipmentTypeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_EquipmentSceneBinding_ActivatedByProfileId] ON [eq].[EquipmentSceneBinding] ([ActivatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_EquipmentSceneBinding_CreatedByProfileId] ON [eq].[EquipmentSceneBinding] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_EquipmentSceneBinding_SceneModelVersionId] ON [eq].[EquipmentSceneBinding] ([SceneModelVersionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UX_SceneBinding_OneActive] ON [eq].[EquipmentSceneBinding] ([EquipmentId]) WHERE [Status] = ''active''');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_IdempotencyRecord_ExpiresUtc] ON [eq].[IdempotencyRecord] ([ExpiresUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Installation_ClosedByEventId] ON [eq].[Installation] ([ClosedByEventId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Installation_InstalledByEventId] ON [eq].[Installation] ([InstalledByEventId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Installation_PartPositionId_EquipmentId] ON [eq].[Installation] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UX_Installation_OneOpenSerialized] ON [eq].[Installation] ([PartPositionId]) WHERE [State] = ''open'' AND [PositionKind] = ''serialized''');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_InstalledInstallationId] ON [eq].[InstallationEvent] ([InstalledInstallationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_PartPositionId_EquipmentId] ON [eq].[InstallationEvent] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_InstallationEvent_PartPositionId_Sequence] ON [eq].[InstallationEvent] ([PartPositionId], [Sequence]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_RecordedByProfileId] ON [eq].[InstallationEvent] ([RecordedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_RemovedInstallationId] ON [eq].[InstallationEvent] ([RemovedInstallationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_ReplacementLineId] ON [eq].[InstallationEvent] ([ReplacementLineId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_SparePartEntryId] ON [eq].[InstallationEvent] ([SparePartEntryId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_InstallationEvent_VoidedByCorrectionId] ON [eq].[InstallationEvent] ([VoidedByCorrectionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_CancelledByProfileId] ON [eq].[Job] ([CancelledByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_CompletedByProfileId] ON [eq].[Job] ([CompletedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_CreatedByProfileId] ON [eq].[Job] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_DisplayChangedByProfileId] ON [eq].[Job] ([DisplayChangedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_EquipmentId_WorkStatus] ON [eq].[Job] ([EquipmentId], [WorkStatus]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_EquipmentTypeCode_WorkStatus] ON [eq].[Job] ([EquipmentTypeCode], [WorkStatus]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_MainInstanceId_EquipmentId] ON [eq].[Job] ([MainInstanceId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Job_Number] ON [eq].[Job] ([Number]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_PartPositionId_EquipmentId_SubInstanceId_MainInstanceId] ON [eq].[Job] ([PartPositionId], [EquipmentId], [SubInstanceId], [MainInstanceId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_Job_SubInstanceId_EquipmentId_MainInstanceId] ON [eq].[Job] ([SubInstanceId], [EquipmentId], [MainInstanceId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_JobCorrection_ActorProfileId] ON [eq].[JobCorrection] ([ActorProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_JobCorrection_JobId_Number] ON [eq].[JobCorrection] ([JobId], [Number]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_JobStatusEvent_ActorProfileId] ON [eq].[JobStatusEvent] ([ActorProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_JobStatusEvent_JobId_OccurredUtc] ON [eq].[JobStatusEvent] ([JobId], [OccurredUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_MainMechanismDefinition_Code] ON [eq].[MainMechanismDefinition] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_MainMechanismInstance_CreatedByProfileId] ON [eq].[MainMechanismInstance] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_MainMechanismInstance_EquipmentId_MainDefinitionId] ON [eq].[MainMechanismInstance] ([EquipmentId], [MainDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_MainMechanismInstance_MainDefinitionId] ON [eq].[MainMechanismInstance] ([MainDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ModelApplicability_SubDefinitionId] ON [eq].[ModelApplicability] ([SubDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ModelApplicability_UpdatedByProfileId] ON [eq].[ModelApplicability] ([UpdatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_OperationalStatusChange_EquipmentId_Sequence] ON [eq].[OperationalStatusChange] ([EquipmentId], [Sequence]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_OperationalStatusChange_RecordedByProfileId] ON [eq].[OperationalStatusChange] ([RecordedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_OperationalStatusChange_RelatedJobId] ON [eq].[OperationalStatusChange] ([RelatedJobId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterDefinition_EquipmentModelId] ON [eq].[ParameterDefinition] ([EquipmentModelId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterGroup_EquipmentModelId] ON [eq].[ParameterGroup] ([EquipmentModelId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterGroupMember_ParameterCode] ON [eq].[ParameterGroupMember] ([ParameterCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterObservation_EquipmentModelId_ParameterCode] ON [eq].[ParameterObservation] ([EquipmentModelId], [ParameterCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterObservation_ImportBatchId] ON [eq].[ParameterObservation] ([ImportBatchId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_ParameterObservation_ObservationKey] ON [eq].[ParameterObservation] ([ObservationKey]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterObservation_ObservedByProfileId] ON [eq].[ParameterObservation] ([ObservedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterObservation_ParameterCode] ON [eq].[ParameterObservation] ([ParameterCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterValue_DecidedByProfileId] ON [eq].[ParameterValue] ([DecidedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ParameterValue_SelectedObservationId] ON [eq].[ParameterValue] ([SelectedObservationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UX_ParameterValue_Current] ON [eq].[ParameterValue] ([ParameterCode], [ScopeType], [ScopeId]) WHERE [IsCurrent] = 1');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PartPosition_ConfirmedByProfileId] ON [eq].[PartPosition] ([ConfirmedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PartPosition_CreatedByProfileId] ON [eq].[PartPosition] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_PartPosition_EquipmentId_SemanticKey] ON [eq].[PartPosition] ([EquipmentId], [SemanticKey]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PartPosition_PositionTemplateId] ON [eq].[PartPosition] ([PositionTemplateId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PartPosition_SparePartTypeId] ON [eq].[PartPosition] ([SparePartTypeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PartPosition_SubInstanceId_EquipmentId_MainInstanceId] ON [eq].[PartPosition] ([SubInstanceId], [EquipmentId], [MainInstanceId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_PositionTemplate_EquipmentModelId_SemanticKey] ON [eq].[PositionTemplate] ([EquipmentModelId], [SemanticKey]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PositionTemplate_SparePartTypeId] ON [eq].[PositionTemplate] ([SparePartTypeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_PositionTemplate_SubDefinitionId] ON [eq].[PositionTemplate] ([SubDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ReferenceImportBatch_Kind_CompletedUtc] ON [eq].[ReferenceImportBatch] ([Kind], [CompletedUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ReplacementLine_InstallationEventId] ON [eq].[ReplacementLine] ([InstallationEventId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_ReplacementLine_JobId_PartPositionId] ON [eq].[ReplacementLine] ([JobId], [PartPositionId]) WHERE [State] = ''committed''');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_ReplacementLine_PartPositionId_EquipmentId] ON [eq].[ReplacementLine] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SceneBindingEntry_BindingId_EquipmentId] ON [eq].[SceneBindingEntry] ([BindingId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_SceneBindingEntry_BindingId_NodeKey] ON [eq].[SceneBindingEntry] ([BindingId], [NodeKey]) WHERE [NodeKey] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_SceneBindingEntry_BindingId_PartPositionId] ON [eq].[SceneBindingEntry] ([BindingId], [PartPositionId]) WHERE [PartPositionId] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SceneBindingEntry_PartPositionId_EquipmentId] ON [eq].[SceneBindingEntry] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SceneBindingEntry_SubInstanceId_EquipmentId] ON [eq].[SceneBindingEntry] ([SubInstanceId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SceneModel_Code] ON [eq].[SceneModel] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SceneModel_EquipmentModelId] ON [eq].[SceneModel] ([EquipmentModelId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SceneModelVersion_SceneModelId_Version] ON [eq].[SceneModelVersion] ([SceneModelId], [Version]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SceneModelVersion_ValidatedByProfileId] ON [eq].[SceneModelVersion] ([ValidatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartCondition_CurrentInstallationId] ON [eq].[SparePartCondition] ([CurrentInstallationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartCondition_PartPositionId_EquipmentId] ON [eq].[SparePartCondition] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartCondition_UpdatedByProfileId] ON [eq].[SparePartCondition] ([UpdatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartConditionHistory_ActorProfileId] ON [eq].[SparePartConditionHistory] ([ActorProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartConditionHistory_JobCorrectionId] ON [eq].[SparePartConditionHistory] ([JobCorrectionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartConditionHistory_JobId] ON [eq].[SparePartConditionHistory] ([JobId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SparePartConditionHistory_PartPositionId_EquipmentId] ON [eq].[SparePartConditionHistory] ([PartPositionId], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SparePartConditionHistory_PartPositionId_Revision] ON [eq].[SparePartConditionHistory] ([PartPositionId], [Revision]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SparePartType_Code] ON [eq].[SparePartType] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SubMechanismDefinition_Code] ON [eq].[SubMechanismDefinition] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SubMechanismDefinition_MainDefinitionId] ON [eq].[SubMechanismDefinition] ([MainDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SubMechanismInstance_CreatedByProfileId] ON [eq].[SubMechanismInstance] ([CreatedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE UNIQUE INDEX [IX_SubMechanismInstance_EquipmentId_SubDefinitionId] ON [eq].[SubMechanismInstance] ([EquipmentId], [SubDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SubMechanismInstance_MainInstanceId_EquipmentId_MainDefinitionId] ON [eq].[SubMechanismInstance] ([MainInstanceId], [EquipmentId], [MainDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    CREATE INDEX [IX_SubMechanismInstance_SubDefinitionId_MainDefinitionId] ON [eq].[SubMechanismInstance] ([SubDefinitionId], [MainDefinitionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    ALTER TABLE [eq].[Equipment] ADD CONSTRAINT [FK_Equipment_CurrentStatusChange] FOREIGN KEY ([CurrentStatusChangeId], [Id]) REFERENCES [eq].[OperationalStatusChange] ([Id], [EquipmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    ALTER TABLE [eq].[Installation] ADD CONSTRAINT [FK_Installation_ClosedByEvent] FOREIGN KEY ([ClosedByEventId]) REFERENCES [eq].[InstallationEvent] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    ALTER TABLE [eq].[Installation] ADD CONSTRAINT [FK_Installation_InstalledByEvent] FOREIGN KEY ([InstalledByEventId]) REFERENCES [eq].[InstallationEvent] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    ALTER TABLE [eq].[InstallationEvent] ADD CONSTRAINT [FK_InstallationEvent_ReplacementLine] FOREIGN KEY ([ReplacementLineId]) REFERENCES [eq].[ReplacementLine] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess'
)
BEGIN
    INSERT INTO [eq].[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261121215719_CatalogueEquipmentAndAccess', N'10.0.14');
END;

COMMIT;
GO

