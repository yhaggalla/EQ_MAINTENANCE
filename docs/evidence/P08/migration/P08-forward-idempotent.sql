BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    ALTER TABLE [eq].[ReferenceImportBatch] DROP CONSTRAINT [CK_ImportBatch_Kind];
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE TABLE [eq].[Document] (
        [Id] uniqueidentifier NOT NULL,
        [Kind] varchar(24) NOT NULL,
        [OriginalFileName] nvarchar(200) NOT NULL,
        [StorageKey] varchar(400) NOT NULL,
        [ContentType] varchar(100) NOT NULL,
        [ByteLength] bigint NOT NULL,
        [Sha256] char(64) NOT NULL,
        [PageCount] int NULL,
        [DrawingNumber] nvarchar(64) NULL,
        [Title] nvarchar(300) NULL,
        [SourceRelativePath] nvarchar(400) NULL,
        [State] varchar(16) NOT NULL,
        [UploadedByProfileId] uniqueidentifier NULL,
        [ImportBatchId] uniqueidentifier NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_Document] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_Document_Kind] CHECK ([Kind] IN ('sourceDrawing', 'sourceManual', 'referencePhoto', 'workEvidence', 'modelAsset', 'facPhoto', 'facPhotoThumbnail')),
        CONSTRAINT [CK_Document_Length] CHECK ([ByteLength] > 0),
        CONSTRAINT [CK_Document_Origin] CHECK ([UploadedByProfileId] IS NOT NULL OR [ImportBatchId] IS NOT NULL),
        CONSTRAINT [CK_Document_Sha] CHECK (LEN([Sha256]) = 64 AND [Sha256] NOT LIKE '%[^0-9a-f]%'),
        CONSTRAINT [CK_Document_State] CHECK ([State] IN ('active', 'removed')),
        CONSTRAINT [FK_Document_ReferenceImportBatch_ImportBatchId] FOREIGN KEY ([ImportBatchId]) REFERENCES [eq].[ReferenceImportBatch] ([Id]),
        CONSTRAINT [FK_Document_UserProfile_UploadedByProfileId] FOREIGN KEY ([UploadedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE TABLE [eq].[DocumentLink] (
        [Id] uniqueidentifier NOT NULL,
        [DocumentId] uniqueidentifier NOT NULL,
        [TargetType] varchar(24) NOT NULL,
        [TargetId] uniqueidentifier NOT NULL,
        [TargetKey] nvarchar(200) NOT NULL,
        [PdfPage] int NOT NULL,
        [Note] nvarchar(500) NULL,
        [ImportBatchId] uniqueidentifier NULL,
        [CreatedUtc] datetime2(3) NOT NULL,
        CONSTRAINT [PK_DocumentLink] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_DocumentLink_Key] CHECK (([TargetType] = 'sceneNode' AND LEN([TargetKey]) > 0) OR ([TargetType] <> 'sceneNode' AND [TargetKey] = '')),
        CONSTRAINT [CK_DocumentLink_Page] CHECK ([PdfPage] >= 0),
        CONSTRAINT [CK_DocumentLink_Target] CHECK ([TargetType] IN ('equipmentModel', 'equipment', 'positionTemplate', 'partPosition', 'parameterObservation', 'sceneNode')),
        CONSTRAINT [FK_DocumentLink_Document_DocumentId] FOREIGN KEY ([DocumentId]) REFERENCES [eq].[Document] ([Id]),
        CONSTRAINT [FK_DocumentLink_ReferenceImportBatch_ImportBatchId] FOREIGN KEY ([ImportBatchId]) REFERENCES [eq].[ReferenceImportBatch] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE TABLE [eq].[JobAttachment] (
        [Id] uniqueidentifier NOT NULL,
        [JobId] uniqueidentifier NOT NULL,
        [DocumentId] uniqueidentifier NOT NULL,
        [ReplacementLineId] uniqueidentifier NULL,
        [Caption] nvarchar(500) NULL,
        [UploadedByProfileId] uniqueidentifier NOT NULL,
        [UploadedUtc] datetime2(3) NOT NULL,
        [State] varchar(16) NOT NULL,
        [RemovedByProfileId] uniqueidentifier NULL,
        [RemovedUtc] datetime2(3) NULL,
        [RemovedReason] nvarchar(500) NULL,
        CONSTRAINT [PK_JobAttachment] PRIMARY KEY ([Id]),
        CONSTRAINT [CK_JobAttachment_Removed] CHECK (([State] = 'active' AND [RemovedUtc] IS NULL AND [RemovedByProfileId] IS NULL) OR ([State] = 'removed' AND [RemovedUtc] IS NOT NULL AND [RemovedByProfileId] IS NOT NULL AND [RemovedReason] IS NOT NULL)),
        CONSTRAINT [CK_JobAttachment_State] CHECK ([State] IN ('active', 'removed')),
        CONSTRAINT [FK_JobAttachment_Document_DocumentId] FOREIGN KEY ([DocumentId]) REFERENCES [eq].[Document] ([Id]),
        CONSTRAINT [FK_JobAttachment_Job_JobId] FOREIGN KEY ([JobId]) REFERENCES [eq].[Job] ([Id]),
        CONSTRAINT [FK_JobAttachment_ReplacementLine_ReplacementLineId] FOREIGN KEY ([ReplacementLineId]) REFERENCES [eq].[ReplacementLine] ([Id]),
        CONSTRAINT [FK_JobAttachment_UserProfile_RemovedByProfileId] FOREIGN KEY ([RemovedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId]),
        CONSTRAINT [FK_JobAttachment_UserProfile_UploadedByProfileId] FOREIGN KEY ([UploadedByProfileId]) REFERENCES [eq].[UserProfile] ([ProfileId])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    EXEC(N'ALTER TABLE [eq].[ReferenceImportBatch] ADD CONSTRAINT [CK_ImportBatch_Kind] CHECK ([Kind] IN (''mechanisms'', ''equipmentTypes'', ''parameters'', ''sceneVersion'', ''fixtures'', ''drawings''))');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_Document_DrawingNumber] ON [eq].[Document] ([DrawingNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_Document_ImportBatchId] ON [eq].[Document] ([ImportBatchId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Document_StorageKey] ON [eq].[Document] ([StorageKey]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_Document_UploadedByProfileId] ON [eq].[Document] ([UploadedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UX_Document_ReferenceSha] ON [eq].[Document] ([Kind], [Sha256]) WHERE [Kind] IN (''sourceDrawing'', ''sourceManual'', ''referencePhoto'')');
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE UNIQUE INDEX [IX_DocumentLink_DocumentId_TargetType_TargetId_TargetKey_PdfPage] ON [eq].[DocumentLink] ([DocumentId], [TargetType], [TargetId], [TargetKey], [PdfPage]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_DocumentLink_ImportBatchId] ON [eq].[DocumentLink] ([ImportBatchId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_DocumentLink_TargetType_TargetId_TargetKey] ON [eq].[DocumentLink] ([TargetType], [TargetId], [TargetKey]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE UNIQUE INDEX [IX_JobAttachment_DocumentId] ON [eq].[JobAttachment] ([DocumentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_JobAttachment_JobId_UploadedUtc] ON [eq].[JobAttachment] ([JobId], [UploadedUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_JobAttachment_RemovedByProfileId] ON [eq].[JobAttachment] ([RemovedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_JobAttachment_ReplacementLineId] ON [eq].[JobAttachment] ([ReplacementLineId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    CREATE INDEX [IX_JobAttachment_UploadedByProfileId] ON [eq].[JobAttachment] ([UploadedByProfileId]);
END;

IF NOT EXISTS (
    SELECT * FROM [eq].[__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence'
)
BEGIN
    INSERT INTO [eq].[__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261122072925_ProtectedDocumentsAndEvidence', N'10.0.14');
END;

COMMIT;
GO

