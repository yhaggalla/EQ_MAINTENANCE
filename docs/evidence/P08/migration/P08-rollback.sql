BEGIN TRANSACTION;
DROP TABLE [eq].[DocumentLink];

DROP TABLE [eq].[JobAttachment];

DROP TABLE [eq].[Document];

ALTER TABLE [eq].[ReferenceImportBatch] DROP CONSTRAINT [CK_ImportBatch_Kind];

ALTER TABLE [eq].[ReferenceImportBatch] ADD CONSTRAINT [CK_ImportBatch_Kind] CHECK ([Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures'));

DELETE FROM [eq].[__EFMigrationsHistory]
WHERE [MigrationId] = N'20261122072925_ProtectedDocumentsAndEvidence';

COMMIT;
GO

