BEGIN TRANSACTION;
ALTER TABLE [eq].[Equipment] DROP CONSTRAINT [FK_Equipment_CurrentStatusChange];

ALTER TABLE [eq].[Equipment] DROP CONSTRAINT [FK_Equipment_EquipmentModel_EquipmentModelId];

ALTER TABLE [eq].[PositionTemplate] DROP CONSTRAINT [FK_PositionTemplate_EquipmentModel_EquipmentModelId];

ALTER TABLE [eq].[Equipment] DROP CONSTRAINT [FK_Equipment_EquipmentType_EquipmentTypeId];

ALTER TABLE [eq].[Job] DROP CONSTRAINT [FK_Job_EquipmentType_EquipmentTypeCode];

ALTER TABLE [eq].[Job] DROP CONSTRAINT [FK_Job_Equipment_EquipmentId];

ALTER TABLE [eq].[MainMechanismInstance] DROP CONSTRAINT [FK_MainMechanismInstance_Equipment_EquipmentId];

ALTER TABLE [eq].[PartPosition] DROP CONSTRAINT [FK_PartPosition_Equipment_EquipmentId];

ALTER TABLE [eq].[SubMechanismInstance] DROP CONSTRAINT [FK_SubMechanismInstance_Equipment_EquipmentId];

ALTER TABLE [eq].[Installation] DROP CONSTRAINT [FK_Installation_ClosedByEvent];

ALTER TABLE [eq].[Installation] DROP CONSTRAINT [FK_Installation_InstalledByEvent];

ALTER TABLE [eq].[ReplacementLine] DROP CONSTRAINT [FK_ReplacementLine_InstallationEvent_InstallationEventId];

DROP TABLE [eq].[AccessPolicyChange];

DROP TABLE [eq].[AccessPolicyEntry];

DROP TABLE [eq].[AccessPolicyVersion];

DROP TABLE [eq].[EqSettings];

DROP TABLE [eq].[IdempotencyRecord];

DROP TABLE [eq].[JobStatusEvent];

DROP TABLE [eq].[ModelApplicability];

DROP TABLE [eq].[ParameterGroupMember];

DROP TABLE [eq].[ParameterGroupTarget];

DROP TABLE [eq].[ParameterObservationSource];

DROP TABLE [eq].[ParameterValue];

DROP TABLE [eq].[SceneBindingEntry];

DROP TABLE [eq].[SceneNode];

DROP TABLE [eq].[SparePartCondition];

DROP TABLE [eq].[ParameterGroup];

DROP TABLE [eq].[ParameterObservation];

DROP TABLE [eq].[EquipmentSceneBinding];

DROP TABLE [eq].[ParameterDefinition];

DROP TABLE [eq].[ReferenceImportBatch];

DROP TABLE [eq].[SceneModelVersion];

DROP TABLE [eq].[SceneModel];

DROP TABLE [eq].[OperationalStatusChange];

DROP TABLE [eq].[EquipmentModel];

DROP TABLE [eq].[EquipmentType];

DROP TABLE [eq].[Equipment];

DROP TABLE [eq].[InstallationEvent];

DROP TABLE [eq].[Installation];

DROP TABLE [eq].[ReplacementLine];

DROP TABLE [eq].[SparePartConditionHistory];

DROP TABLE [eq].[JobCorrection];

DROP TABLE [eq].[Job];

DROP TABLE [eq].[PartPosition];

DROP TABLE [eq].[PositionTemplate];

DROP TABLE [eq].[SubMechanismInstance];

DROP TABLE [eq].[SparePartType];

DROP TABLE [eq].[MainMechanismInstance];

DROP TABLE [eq].[SubMechanismDefinition];

DROP TABLE [eq].[MainMechanismDefinition];

DROP INDEX [IX_AuditEntry_EquipmentId_Id] ON [eq].[AuditEntry];

DROP SEQUENCE [eq].[JobNumber];

DELETE FROM [eq].[__EFMigrationsHistory]
WHERE [MigrationId] = N'20261121215719_CatalogueEquipmentAndAccess';

COMMIT;
GO

