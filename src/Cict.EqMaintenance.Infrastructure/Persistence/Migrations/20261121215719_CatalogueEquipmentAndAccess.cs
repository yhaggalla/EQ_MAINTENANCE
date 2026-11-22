using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CatalogueEquipmentAndAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "JobNumber",
                schema: "eq");

            migrationBuilder.CreateTable(
                name: "AccessPolicyChange",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    PolicyVersion = table.Column<long>(type: "bigint", nullable: false),
                    RoleCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    FeatureKey = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    OldIsOn = table.Column<bool>(type: "bit", nullable: false),
                    NewIsOn = table.Column<bool>(type: "bit", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AccessPolicyChange", x => x.Id);
                    table.CheckConstraint("CK_AccessPolicyChange_Toggleable", "([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.oneTimeJobs.add') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.masterList.manage') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'export.excel')");
                    table.ForeignKey(
                        name: "FK_AccessPolicyChange_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "AccessPolicyEntry",
                schema: "eq",
                columns: table => new
                {
                    RoleCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    FeatureKey = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    IsOn = table.Column<bool>(type: "bit", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AccessPolicyEntry", x => new { x.RoleCode, x.FeatureKey });
                    table.CheckConstraint("CK_AccessPolicyEntry_Toggleable", "([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.fleet.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'eq.jobs.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.dashboard.view') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'fac.jobs.view') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.oneTimeJobs.add') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'fac.masterList.manage') OR ([RoleCode] = 'eq-maintenance:management' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:eq-team' AND [FeatureKey] = 'export.excel') OR ([RoleCode] = 'eq-maintenance:fac-team' AND [FeatureKey] = 'export.excel')");
                    table.ForeignKey(
                        name: "FK_AccessPolicyEntry_UserProfile_UpdatedByProfileId",
                        column: x => x.UpdatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "AccessPolicyVersion",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AccessPolicyVersion", x => x.Id);
                    table.CheckConstraint("CK_AccessPolicyVersion_Single", "[Id] = 1");
                    table.CheckConstraint("CK_AccessPolicyVersion_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_AccessPolicyVersion_UserProfile_UpdatedByProfileId",
                        column: x => x.UpdatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "EqSettings",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    SparePartDueSoonDays = table.Column<int>(type: "int", nullable: false),
                    FleetRefreshSeconds = table.Column<int>(type: "int", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EqSettings", x => x.Id);
                    table.CheckConstraint("CK_EqSettings_DueSoon", "[SparePartDueSoonDays] BETWEEN 1 AND 365");
                    table.CheckConstraint("CK_EqSettings_Refresh", "[FleetRefreshSeconds] BETWEEN 15 AND 3600");
                    table.CheckConstraint("CK_EqSettings_Single", "[Id] = 1");
                    table.ForeignKey(
                        name: "FK_EqSettings_UserProfile_UpdatedByProfileId",
                        column: x => x.UpdatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "EquipmentType",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EquipmentType", x => x.Id);
                    table.UniqueConstraint("AK_EquipmentType_Code", x => x.Code);
                    table.CheckConstraint("CK_EquipmentType_Origin", "[Origin] IN ('referenceImport', 'admin')");
                });

            migrationBuilder.CreateTable(
                name: "IdempotencyRecord",
                schema: "eq",
                columns: table => new
                {
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Key = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Operation = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    TargetId = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: true),
                    RequestHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    ResponseStatus = table.Column<int>(type: "int", nullable: false),
                    ResponseBodyJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ExpiresUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IdempotencyRecord", x => new { x.ActorProfileId, x.Key });
                    table.ForeignKey(
                        name: "FK_IdempotencyRecord_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "MainMechanismDefinition",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    SourceName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ImportedValuesHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    SourceLine = table.Column<int>(type: "int", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MainMechanismDefinition", x => x.Id);
                    table.CheckConstraint("CK_MainDef_Code", "LEN([Code]) = 2 AND [Code] NOT LIKE '%[^0-9]%' AND [Code] <> '10' AND [Code] <> '00'");
                    table.CheckConstraint("CK_MainDef_Origin", "[Origin] IN ('referenceImport', 'admin')");
                });

            migrationBuilder.CreateTable(
                name: "ReferenceImportBatch",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    SourceName = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: false),
                    SourceSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    Outcome = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ReportJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    StartedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RunBy = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReferenceImportBatch", x => x.Id);
                    table.CheckConstraint("CK_ImportBatch_Kind", "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures')");
                    table.CheckConstraint("CK_ImportBatch_Outcome", "[Outcome] IN ('applied', 'conflicts', 'noChange', 'refused')");
                });

            migrationBuilder.CreateTable(
                name: "SparePartType",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    DefaultExpectedLifeMonths = table.Column<int>(type: "int", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SparePartType", x => x.Id);
                    table.CheckConstraint("CK_SparePartType_Life", "[DefaultExpectedLifeMonths] IS NULL OR [DefaultExpectedLifeMonths] BETWEEN 1 AND 600");
                });

            migrationBuilder.CreateTable(
                name: "EquipmentModel",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    EquipmentTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    Status = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    TemplateRevision = table.Column<int>(type: "int", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EquipmentModel", x => x.Id);
                    table.CheckConstraint("CK_EquipmentModel_Origin", "[Origin] IN ('referenceImport', 'admin')");
                    table.CheckConstraint("CK_EquipmentModel_Revision", "[TemplateRevision] >= 0");
                    table.CheckConstraint("CK_EquipmentModel_Status", "[Status] IN ('draft', 'active', 'retired')");
                    table.ForeignKey(
                        name: "FK_EquipmentModel_EquipmentType_EquipmentTypeId",
                        column: x => x.EquipmentTypeId,
                        principalSchema: "eq",
                        principalTable: "EquipmentType",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "SubMechanismDefinition",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    MainDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    SourceName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    SourceDescription = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    NameDecision = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsReserved = table.Column<bool>(type: "bit", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ImportedValuesHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    SourceLine = table.Column<int>(type: "int", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SubMechanismDefinition", x => x.Id);
                    table.UniqueConstraint("AK_SubDef_Id_Main", x => new { x.Id, x.MainDefinitionId });
                    table.CheckConstraint("CK_SubDef_Code", "LEN([Code]) = 3 AND [Code] NOT LIKE '%[^0-9]%'");
                    table.CheckConstraint("CK_SubDef_Named", "[IsReserved] = 1 OR [Name] IS NOT NULL");
                    table.CheckConstraint("CK_SubDef_NameDecision", "[NameDecision] IN ('preserve_source', 'user_confirmed_2026-10-21', 'admin_defined', 'admin_renamed')");
                    table.CheckConstraint("CK_SubDef_Origin", "[Origin] IN ('referenceImport', 'admin')");
                    table.CheckConstraint("CK_SubDef_Reserved", "[IsReserved] = 0 OR ([IsActive] = 0 AND [Name] IS NULL)");
                    table.ForeignKey(
                        name: "FK_SubMechanismDefinition_MainMechanismDefinition_MainDefinitionId",
                        column: x => x.MainDefinitionId,
                        principalSchema: "eq",
                        principalTable: "MainMechanismDefinition",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ParameterDefinition",
                schema: "eq",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                    DataType = table.Column<string>(type: "varchar(8)", unicode: false, maxLength: 8, nullable: false),
                    Stage1Use = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Condition = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    MechanismCode = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterDefinition", x => x.Code);
                    table.CheckConstraint("CK_ParameterDefinition_AdminScope", "[Origin] <> 'admin' OR [EquipmentModelId] IS NOT NULL");
                    table.CheckConstraint("CK_ParameterDefinition_DataType", "[DataType] IN ('number', 'text')");
                    table.CheckConstraint("CK_ParameterDefinition_Origin", "[Origin] IN ('referenceImport', 'componentReference', 'admin')");
                    table.CheckConstraint("CK_ParameterDefinition_Use", "[Stage1Use] IN ('major', 'technical')");
                    table.ForeignKey(
                        name: "FK_ParameterDefinition_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ParameterGroup",
                schema: "eq",
                columns: table => new
                {
                    Code = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Origin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterGroup", x => x.Code);
                    table.ForeignKey(
                        name: "FK_ParameterGroup_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "SceneModel",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SceneModel", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SceneModel_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ModelApplicability",
                schema: "eq",
                columns: table => new
                {
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SubDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    SourceReference = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    UpdatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ModelApplicability", x => new { x.EquipmentModelId, x.SubDefinitionId });
                    table.CheckConstraint("CK_ModelApplicability_State", "[State] IN ('applicable', 'notApplicable', 'unknown')");
                    table.ForeignKey(
                        name: "FK_ModelApplicability_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ModelApplicability_SubMechanismDefinition_SubDefinitionId",
                        column: x => x.SubDefinitionId,
                        principalSchema: "eq",
                        principalTable: "SubMechanismDefinition",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ModelApplicability_UserProfile_UpdatedByProfileId",
                        column: x => x.UpdatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "PositionTemplate",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SemanticKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: false),
                    SubDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DisplayName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PositionKind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Category = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: true),
                    DefaultUom = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    NominalQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: true),
                    SourceReferencesJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    Status = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    SparePartTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PositionTemplate", x => x.Id);
                    table.CheckConstraint("CK_PositionTemplate_Kind", "[PositionKind] IN ('serialized', 'quantityLot')");
                    table.CheckConstraint("CK_PositionTemplate_NotContainer", "[SemanticKey] NOT LIKE 'container.%'");
                    table.CheckConstraint("CK_PositionTemplate_Serialized", "[PositionKind] <> 'serialized' OR [DefaultUom] = 'ea'");
                    table.CheckConstraint("CK_PositionTemplate_Status", "[Status] IN ('draft', 'confirmed', 'deactivated')");
                    table.ForeignKey(
                        name: "FK_PositionTemplate_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PositionTemplate_SparePartType_SparePartTypeId",
                        column: x => x.SparePartTypeId,
                        principalSchema: "eq",
                        principalTable: "SparePartType",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PositionTemplate_SubMechanismDefinition_SubDefinitionId",
                        column: x => x.SubDefinitionId,
                        principalSchema: "eq",
                        principalTable: "SubMechanismDefinition",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ParameterObservation",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ParameterCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NumericValue = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: true),
                    TextValue = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Unit = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                    Condition = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    DrawingNumber = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    PdfPage = table.Column<int>(type: "int", nullable: true),
                    Verification = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    ObservationKey = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    ImportBatchId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ObservedBy = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ObservedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RecordedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterObservation", x => x.Id);
                    table.CheckConstraint("CK_ParameterObservation_By", "[ObservedBy] IN ('referenceImport', 'admin')");
                    table.CheckConstraint("CK_ParameterObservation_Value", "([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)");
                    table.ForeignKey(
                        name: "FK_ParameterObservation_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ParameterObservation_ParameterDefinition_ParameterCode",
                        column: x => x.ParameterCode,
                        principalSchema: "eq",
                        principalTable: "ParameterDefinition",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_ParameterObservation_ReferenceImportBatch_ImportBatchId",
                        column: x => x.ImportBatchId,
                        principalSchema: "eq",
                        principalTable: "ReferenceImportBatch",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ParameterObservation_UserProfile_ObservedByProfileId",
                        column: x => x.ObservedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "ParameterGroupMember",
                schema: "eq",
                columns: table => new
                {
                    GroupCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    ParameterCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterGroupMember", x => new { x.GroupCode, x.ParameterCode });
                    table.ForeignKey(
                        name: "FK_ParameterGroupMember_ParameterDefinition_ParameterCode",
                        column: x => x.ParameterCode,
                        principalSchema: "eq",
                        principalTable: "ParameterDefinition",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_ParameterGroupMember_ParameterGroup_GroupCode",
                        column: x => x.GroupCode,
                        principalSchema: "eq",
                        principalTable: "ParameterGroup",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "ParameterGroupTarget",
                schema: "eq",
                columns: table => new
                {
                    GroupCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    TargetType = table.Column<string>(type: "varchar(8)", unicode: false, maxLength: 8, nullable: false),
                    TargetKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterGroupTarget", x => new { x.GroupCode, x.TargetType, x.TargetKey });
                    table.CheckConstraint("CK_ParameterGroupTarget_Type", "[TargetType] IN ('area', 'node')");
                    table.ForeignKey(
                        name: "FK_ParameterGroupTarget_ParameterGroup_GroupCode",
                        column: x => x.GroupCode,
                        principalSchema: "eq",
                        principalTable: "ParameterGroup",
                        principalColumn: "Code");
                });

            migrationBuilder.CreateTable(
                name: "SceneModelVersion",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SceneModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    ManifestRevision = table.Column<int>(type: "int", nullable: true),
                    Status = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ManifestSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    AssetSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    AssetBytes = table.Column<long>(type: "bigint", nullable: true),
                    GeneratorJson = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    Units = table.Column<string>(type: "varchar(8)", unicode: false, maxLength: 8, nullable: false),
                    BoundsJson = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    TriangleCount = table.Column<int>(type: "int", nullable: true),
                    ValidationReportJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SourcePath = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: false),
                    RegisteredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ValidatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    ValidatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SceneModelVersion", x => x.Id);
                    table.CheckConstraint("CK_SceneModelVersion_Status", "[Status] IN ('draft', 'validated', 'active', 'retired')");
                    table.ForeignKey(
                        name: "FK_SceneModelVersion_SceneModel_SceneModelId",
                        column: x => x.SceneModelId,
                        principalSchema: "eq",
                        principalTable: "SceneModel",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SceneModelVersion_UserProfile_ValidatedByProfileId",
                        column: x => x.ValidatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "ParameterObservationSource",
                schema: "eq",
                columns: table => new
                {
                    ObservationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Ordinal = table.Column<int>(type: "int", nullable: false),
                    DocumentNumber = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    PdfPage = table.Column<int>(type: "int", nullable: true),
                    Locator = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterObservationSource", x => new { x.ObservationId, x.Ordinal });
                    table.ForeignKey(
                        name: "FK_ParameterObservationSource_ParameterObservation_ObservationId",
                        column: x => x.ObservationId,
                        principalSchema: "eq",
                        principalTable: "ParameterObservation",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "ParameterValue",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ParameterCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    ScopeType = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ScopeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NumericValue = table.Column<decimal>(type: "decimal(18,4)", precision: 18, scale: 4, nullable: true),
                    TextValue = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Unit = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                    Condition = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Basis = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    SelectedObservationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    SourceNote = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    DecidedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DecidedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    IsCurrent = table.Column<bool>(type: "bit", nullable: false),
                    SupersededByValueId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ParameterValue", x => x.Id);
                    table.CheckConstraint("CK_ParameterValue_Basis", "[Basis] IN ('resolvedConflict', 'adminEntered', 'equipmentOverride')");
                    table.CheckConstraint("CK_ParameterValue_Scope", "[ScopeType] IN ('equipmentModel', 'equipment')");
                    table.CheckConstraint("CK_ParameterValue_Value", "([NumericValue] IS NULL AND [TextValue] IS NOT NULL) OR ([NumericValue] IS NOT NULL AND [TextValue] IS NULL)");
                    table.ForeignKey(
                        name: "FK_ParameterValue_ParameterDefinition_ParameterCode",
                        column: x => x.ParameterCode,
                        principalSchema: "eq",
                        principalTable: "ParameterDefinition",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_ParameterValue_ParameterObservation_SelectedObservationId",
                        column: x => x.SelectedObservationId,
                        principalSchema: "eq",
                        principalTable: "ParameterObservation",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ParameterValue_UserProfile_DecidedByProfileId",
                        column: x => x.DecidedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "SceneNode",
                schema: "eq",
                columns: table => new
                {
                    SceneModelVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NodeKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: false),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    MainCode = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: true),
                    SubCode = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: true),
                    ParentNodeKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: true),
                    Label = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Pickable = table.Column<bool>(type: "bit", nullable: false),
                    PickPriority = table.Column<int>(type: "int", nullable: true),
                    PositionKind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    Uom = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: true),
                    Category = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: true),
                    ModesJson = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ProvenanceJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    BoundsJson = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SceneNode", x => new { x.SceneModelVersionId, x.NodeKey });
                    table.CheckConstraint("CK_SceneNode_Kind", "[Kind] IN ('position', 'hotspot', 'container', 'decorative')");
                    table.ForeignKey(
                        name: "FK_SceneNode_SceneModelVersion_SceneModelVersionId",
                        column: x => x.SceneModelVersionId,
                        principalSchema: "eq",
                        principalTable: "SceneModelVersion",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "Equipment",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    NormalizedCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    EquipmentTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentModelId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ModelAssociationState = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ModelAssociationNote = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ModelAssociatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ModelAssociatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    Lifecycle = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    RetiredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    RetiredByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RetiredReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    SerialNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Manufacturer = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CommissionedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    CurrentStatus = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    CurrentStatusChangeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CurrentStatusSinceUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    LastActivityUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    DataOrigin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Equipment", x => x.Id);
                    table.CheckConstraint("CK_Equipment_Lifecycle", "[Lifecycle] IN ('active', 'retired')");
                    table.CheckConstraint("CK_Equipment_ModelAssociation", "([ModelAssociationState] = 'unassigned' AND [EquipmentModelId] IS NULL) OR ([ModelAssociationState] = 'verified' AND [EquipmentModelId] IS NOT NULL)");
                    table.CheckConstraint("CK_Equipment_NormalizedCode", "[NormalizedCode] = UPPER(LTRIM(RTRIM([Code])))");
                    table.CheckConstraint("CK_Equipment_Origin", "[DataOrigin] IN ('admin', 'referenceImport', 'developmentFixture')");
                    table.CheckConstraint("CK_Equipment_Retired", "[Lifecycle] = 'active' OR ([RetiredUtc] IS NOT NULL AND [RetiredReason] IS NOT NULL)");
                    table.CheckConstraint("CK_Equipment_Status", "[CurrentStatus] IN ('readyForOps', 'isolated')");
                    table.ForeignKey(
                        name: "FK_Equipment_EquipmentModel_EquipmentModelId",
                        column: x => x.EquipmentModelId,
                        principalSchema: "eq",
                        principalTable: "EquipmentModel",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Equipment_EquipmentType_EquipmentTypeId",
                        column: x => x.EquipmentTypeId,
                        principalSchema: "eq",
                        principalTable: "EquipmentType",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Equipment_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_Equipment_UserProfile_ModelAssociatedByProfileId",
                        column: x => x.ModelAssociatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_Equipment_UserProfile_RetiredByProfileId",
                        column: x => x.RetiredByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "EquipmentSceneBinding",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SceneModelVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Status = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ValidationReportJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActivatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActivatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EquipmentSceneBinding", x => x.Id);
                    table.UniqueConstraint("AK_SceneBinding_Id_Equipment", x => new { x.Id, x.EquipmentId });
                    table.CheckConstraint("CK_SceneBinding_Status", "[Status] IN ('draft', 'active', 'superseded')");
                    table.ForeignKey(
                        name: "FK_EquipmentSceneBinding_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_EquipmentSceneBinding_SceneModelVersion_SceneModelVersionId",
                        column: x => x.SceneModelVersionId,
                        principalSchema: "eq",
                        principalTable: "SceneModelVersion",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_EquipmentSceneBinding_UserProfile_ActivatedByProfileId",
                        column: x => x.ActivatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_EquipmentSceneBinding_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "MainMechanismInstance",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MainDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MainMechanismInstance", x => x.Id);
                    table.UniqueConstraint("AK_MainInstance_Id_Equipment", x => new { x.Id, x.EquipmentId });
                    table.UniqueConstraint("AK_MainInstance_Id_Equipment_Def", x => new { x.Id, x.EquipmentId, x.MainDefinitionId });
                    table.CheckConstraint("CK_MainInstance_State", "[State] IN ('active', 'deactivated')");
                    table.ForeignKey(
                        name: "FK_MainMechanismInstance_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MainMechanismInstance_MainMechanismDefinition_MainDefinitionId",
                        column: x => x.MainDefinitionId,
                        principalSchema: "eq",
                        principalTable: "MainMechanismDefinition",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_MainMechanismInstance_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "SubMechanismInstance",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MainInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MainDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SubDefinitionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    InstantiatedFromTemplateRevision = table.Column<int>(type: "int", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SubMechanismInstance", x => x.Id);
                    table.UniqueConstraint("AK_SubInstance_Id_Equipment", x => new { x.Id, x.EquipmentId });
                    table.UniqueConstraint("AK_SubInstance_Id_Equipment_Main", x => new { x.Id, x.EquipmentId, x.MainInstanceId });
                    table.CheckConstraint("CK_SubInstance_State", "[State] IN ('active', 'deactivated')");
                    table.ForeignKey(
                        name: "FK_SubInstance_MainInstance_Chain",
                        columns: x => new { x.MainInstanceId, x.EquipmentId, x.MainDefinitionId },
                        principalSchema: "eq",
                        principalTable: "MainMechanismInstance",
                        principalColumns: new[] { "Id", "EquipmentId", "MainDefinitionId" });
                    table.ForeignKey(
                        name: "FK_SubInstance_SubDefinition_Parent",
                        columns: x => new { x.SubDefinitionId, x.MainDefinitionId },
                        principalSchema: "eq",
                        principalTable: "SubMechanismDefinition",
                        principalColumns: new[] { "Id", "MainDefinitionId" });
                    table.ForeignKey(
                        name: "FK_SubMechanismInstance_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SubMechanismInstance_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "PartPosition",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MainInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SubInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SemanticKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: false),
                    DisplayName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PositionKind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Category = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: true),
                    Uom = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    NominalQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: true),
                    PositionTemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ConfirmedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ConfirmedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    LastEventSequence = table.Column<int>(type: "int", nullable: false),
                    SourceReferencesJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    IsMajorSparePart = table.Column<bool>(type: "bit", nullable: false),
                    SparePartTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ExpectedLifeMonthsOverride = table.Column<int>(type: "int", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PartPosition", x => x.Id);
                    table.UniqueConstraint("AK_PartPosition_Chain", x => new { x.Id, x.EquipmentId, x.SubInstanceId, x.MainInstanceId });
                    table.UniqueConstraint("AK_PartPosition_Id_Equipment", x => new { x.Id, x.EquipmentId });
                    table.CheckConstraint("CK_PartPosition_Confirmed", "[State] = 'draft' OR [ConfirmedUtc] IS NOT NULL");
                    table.CheckConstraint("CK_PartPosition_Kind", "[PositionKind] IN ('serialized', 'quantityLot')");
                    table.CheckConstraint("CK_PartPosition_Life", "[ExpectedLifeMonthsOverride] IS NULL OR [ExpectedLifeMonthsOverride] BETWEEN 1 AND 600");
                    table.CheckConstraint("CK_PartPosition_NotContainer", "[SemanticKey] NOT LIKE 'container.%'");
                    table.CheckConstraint("CK_PartPosition_Serialized", "[PositionKind] <> 'serialized' OR ([Uom] = 'ea' AND ([NominalQuantity] IS NULL OR [NominalQuantity] = 1))");
                    table.CheckConstraint("CK_PartPosition_SparePart", "[IsMajorSparePart] = 0 OR [SparePartTypeId] IS NOT NULL");
                    table.CheckConstraint("CK_PartPosition_State", "[State] IN ('draft', 'active', 'deactivated')");
                    table.ForeignKey(
                        name: "FK_PartPosition_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PartPosition_PositionTemplate_PositionTemplateId",
                        column: x => x.PositionTemplateId,
                        principalSchema: "eq",
                        principalTable: "PositionTemplate",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PartPosition_SparePartType_SparePartTypeId",
                        column: x => x.SparePartTypeId,
                        principalSchema: "eq",
                        principalTable: "SparePartType",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_PartPosition_SubInstance_Chain",
                        columns: x => new { x.SubInstanceId, x.EquipmentId, x.MainInstanceId },
                        principalSchema: "eq",
                        principalTable: "SubMechanismInstance",
                        principalColumns: new[] { "Id", "EquipmentId", "MainInstanceId" });
                    table.ForeignKey(
                        name: "FK_PartPosition_UserProfile_ConfirmedByProfileId",
                        column: x => x.ConfirmedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_PartPosition_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "Job",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Number = table.Column<string>(type: "varchar(20)", unicode: false, maxLength: 20, nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EquipmentTypeCode = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: true),
                    TargetLevel = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    MainInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SubInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    Priority = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    PlannedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    ResponsiblePerson = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    WorkStatus = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    CompletedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    CompletionNote = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    CompletedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ProgressPercent = table.Column<int>(type: "int", nullable: true),
                    ProgressUpdatedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    ProgressNote = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    IsCancelled = table.Column<bool>(type: "bit", nullable: false),
                    CancelledUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    CancelledByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CancellationReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ShowOnDashboard = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    DisplayChangedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    DisplayChangedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ReopenCount = table.Column<int>(type: "int", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Job", x => x.Id);
                    table.CheckConstraint("CK_Job_Cancel", "[IsCancelled] = 0 OR ([CancelledUtc] IS NOT NULL AND [CancellationReason] IS NOT NULL AND [WorkStatus] <> 'completed')");
                    table.CheckConstraint("CK_Job_Completed", "[WorkStatus] <> 'completed' OR ([CompletedOn] IS NOT NULL AND [CompletedUtc] IS NOT NULL AND [CompletedByProfileId] IS NOT NULL)");
                    table.CheckConstraint("CK_Job_Kind", "[Kind] IN ('repair', 'replacement', 'project')");
                    table.CheckConstraint("CK_Job_Priority", "[Priority] IS NULL OR [Priority] IN ('low', 'normal', 'high')");
                    table.CheckConstraint("CK_Job_Progress", "[ProgressPercent] IS NULL OR [ProgressPercent] BETWEEN 0 AND 100");
                    table.CheckConstraint("CK_Job_Scope", "([EquipmentId] IS NOT NULL AND [EquipmentTypeCode] IS NULL) OR ([EquipmentId] IS NULL AND [EquipmentTypeCode] IS NOT NULL)");
                    table.CheckConstraint("CK_Job_Target", "([TargetLevel] = 'equipment' AND [MainInstanceId] IS NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'main' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'sub' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NULL) OR ([TargetLevel] = 'part' AND [MainInstanceId] IS NOT NULL AND [SubInstanceId] IS NOT NULL AND [PartPositionId] IS NOT NULL)");
                    table.CheckConstraint("CK_Job_TypeScopeTarget", "[EquipmentId] IS NOT NULL OR ([TargetLevel] = 'equipment')");
                    table.CheckConstraint("CK_Job_WorkStatus", "[WorkStatus] IN ('pending', 'current', 'completed')");
                    table.ForeignKey(
                        name: "FK_Job_EquipmentType_EquipmentTypeCode",
                        column: x => x.EquipmentTypeCode,
                        principalSchema: "eq",
                        principalTable: "EquipmentType",
                        principalColumn: "Code");
                    table.ForeignKey(
                        name: "FK_Job_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Job_MainInstance_Equipment",
                        columns: x => new { x.MainInstanceId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "MainMechanismInstance",
                        principalColumns: new[] { "Id", "EquipmentId" });
                    table.ForeignKey(
                        name: "FK_Job_PartPosition_Chain",
                        columns: x => new { x.PartPositionId, x.EquipmentId, x.SubInstanceId, x.MainInstanceId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId", "SubInstanceId", "MainInstanceId" });
                    table.ForeignKey(
                        name: "FK_Job_SubInstance_Chain",
                        columns: x => new { x.SubInstanceId, x.EquipmentId, x.MainInstanceId },
                        principalSchema: "eq",
                        principalTable: "SubMechanismInstance",
                        principalColumns: new[] { "Id", "EquipmentId", "MainInstanceId" });
                    table.ForeignKey(
                        name: "FK_Job_UserProfile_CancelledByProfileId",
                        column: x => x.CancelledByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_Job_UserProfile_CompletedByProfileId",
                        column: x => x.CompletedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_Job_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_Job_UserProfile_DisplayChangedByProfileId",
                        column: x => x.DisplayChangedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "SceneBindingEntry",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BindingId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    NodeKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: true),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SubInstanceId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Source = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SceneBindingEntry", x => x.Id);
                    table.CheckConstraint("CK_SceneBindingEntry_NoVisual", "([Source] = 'noVisual' AND [NodeKey] IS NULL) OR ([Source] <> 'noVisual' AND [NodeKey] IS NOT NULL)");
                    table.CheckConstraint("CK_SceneBindingEntry_Source", "[Source] IN ('exactKey', 'adminMapping', 'noVisual')");
                    table.CheckConstraint("CK_SceneBindingEntry_Target", "([PartPositionId] IS NOT NULL AND [SubInstanceId] IS NULL) OR ([PartPositionId] IS NULL AND [SubInstanceId] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_SceneBindingEntry_Binding_Equipment",
                        columns: x => new { x.BindingId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "EquipmentSceneBinding",
                        principalColumns: new[] { "Id", "EquipmentId" });
                    table.ForeignKey(
                        name: "FK_SceneBindingEntry_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                    table.ForeignKey(
                        name: "FK_SceneBindingEntry_SubInstance_Equipment",
                        columns: x => new { x.SubInstanceId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "SubMechanismInstance",
                        principalColumns: new[] { "Id", "EquipmentId" });
                });

            migrationBuilder.CreateTable(
                name: "JobCorrection",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Number = table.Column<int>(type: "int", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ItemsJson = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobCorrection", x => x.Id);
                    table.ForeignKey(
                        name: "FK_JobCorrection_Job_JobId",
                        column: x => x.JobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_JobCorrection_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "JobStatusEvent",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    FromStatus = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    ToStatus = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    BusinessDate = table.Column<DateOnly>(type: "date", nullable: true),
                    Percent = table.Column<int>(type: "int", nullable: true),
                    PreviousPercent = table.Column<int>(type: "int", nullable: true),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobStatusEvent", x => x.Id);
                    table.ForeignKey(
                        name: "FK_JobStatusEvent_Job_JobId",
                        column: x => x.JobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_JobStatusEvent_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "OperationalStatusChange",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Status = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    PreviousStatus = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    PreviousChangeId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RelatedJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    EffectiveUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RecordedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OperationalStatusChange", x => x.Id);
                    table.UniqueConstraint("AK_StatusChange_Id_Equipment", x => new { x.Id, x.EquipmentId });
                    table.CheckConstraint("CK_StatusChange_Init", "([Kind] = 'initialization' AND [PreviousStatus] IS NULL AND [PreviousChangeId] IS NULL) OR ([Kind] = 'change' AND [PreviousStatus] IS NOT NULL AND [PreviousChangeId] IS NOT NULL)");
                    table.CheckConstraint("CK_StatusChange_IsolatedReason", "[Status] <> 'isolated' OR [Reason] IS NOT NULL");
                    table.CheckConstraint("CK_StatusChange_Kind", "[Kind] IN ('initialization', 'change')");
                    table.CheckConstraint("CK_StatusChange_Previous", "[PreviousStatus] IS NULL OR [PreviousStatus] IN ('readyForOps', 'isolated')");
                    table.CheckConstraint("CK_StatusChange_Sequence", "[Sequence] >= 1");
                    table.CheckConstraint("CK_StatusChange_Status", "[Status] IN ('readyForOps', 'isolated')");
                    table.ForeignKey(
                        name: "FK_OperationalStatusChange_Equipment_EquipmentId",
                        column: x => x.EquipmentId,
                        principalSchema: "eq",
                        principalTable: "Equipment",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_OperationalStatusChange_Job_RelatedJobId",
                        column: x => x.RelatedJobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_OperationalStatusChange_UserProfile_RecordedByProfileId",
                        column: x => x.RecordedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "SparePartConditionHistory",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Source = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    BeforeJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    AfterJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReplacementLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    InstallationEventId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    JobCorrectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SparePartConditionHistory", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SparePartConditionHistory_JobCorrection_JobCorrectionId",
                        column: x => x.JobCorrectionId,
                        principalSchema: "eq",
                        principalTable: "JobCorrection",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SparePartConditionHistory_Job_JobId",
                        column: x => x.JobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SparePartConditionHistory_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_SparePartHistory_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                });

            migrationBuilder.CreateTable(
                name: "Installation",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PositionKind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ItemDescription = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Manufacturer = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ModelOrPartNumber = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    SerialNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    InstalledQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: false),
                    Uom = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    RemainingQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: false),
                    InstalledOn = table.Column<DateOnly>(type: "date", nullable: true),
                    InstalledByEventId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ClosedByEventId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ClosedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Installation", x => x.Id);
                    table.CheckConstraint("CK_Installation_Kind", "[PositionKind] IN ('serialized', 'quantityLot')");
                    table.CheckConstraint("CK_Installation_Quantity", "[InstalledQuantity] > 0 AND [RemainingQuantity] >= 0 AND [RemainingQuantity] <= [InstalledQuantity]");
                    table.CheckConstraint("CK_Installation_Serialized", "[PositionKind] <> 'serialized' OR ([InstalledQuantity] = 1 AND [Uom] = 'ea')");
                    table.CheckConstraint("CK_Installation_State", "[State] IN ('open', 'closed', 'voided')");
                    table.ForeignKey(
                        name: "FK_Installation_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                });

            migrationBuilder.CreateTable(
                name: "SparePartCondition",
                schema: "eq",
                columns: table => new
                {
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Condition = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    ReplacedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    ReplacedPartial = table.Column<bool>(type: "bit", nullable: false),
                    Brand = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ModelOrPartNumber = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    SerialNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ItemDescription = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Remarks = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CurrentInstallationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LastSource = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    LastJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LastReplacementLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SparePartCondition", x => x.PartPositionId);
                    table.CheckConstraint("CK_SparePartCondition_Condition", "[Condition] IS NULL OR [Condition] IN ('original', 'replaced')");
                    table.CheckConstraint("CK_SparePartCondition_Dates", "([Condition] IS NULL) OR ([Condition] = 'replaced' AND [ReplacedOn] IS NOT NULL) OR ([Condition] = 'original' AND [ReplacedOn] IS NULL)");
                    table.ForeignKey(
                        name: "FK_SparePartCondition_Installation_CurrentInstallationId",
                        column: x => x.CurrentInstallationId,
                        principalSchema: "eq",
                        principalTable: "Installation",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_SparePartCondition_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                    table.ForeignKey(
                        name: "FK_SparePartCondition_UserProfile_UpdatedByProfileId",
                        column: x => x.UpdatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "InstallationEvent",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ReplacementLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SparePartEntryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    BusinessDate = table.Column<DateOnly>(type: "date", nullable: true),
                    RemovedInstallationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RemovedQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: true),
                    RemovedItemKnown = table.Column<bool>(type: "bit", nullable: false),
                    RemovedItemDescription = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RemovedItemSerial = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    InstalledInstallationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RecordedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RecordedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    VoidedByCorrectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    VoidedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InstallationEvent", x => x.Id);
                    table.CheckConstraint("CK_InstallationEvent_Kind", "[Kind] IN ('replacement', 'baselineRecorded', 'conditionReplacement')");
                    table.CheckConstraint("CK_InstallationEvent_Line", "([Kind] = 'replacement' AND [ReplacementLineId] IS NOT NULL) OR ([Kind] <> 'replacement' AND [ReplacementLineId] IS NULL)");
                    table.CheckConstraint("CK_InstallationEvent_Sequence", "[Sequence] >= 1");
                    table.ForeignKey(
                        name: "FK_InstallationEvent_InstalledInstallation",
                        column: x => x.InstalledInstallationId,
                        principalSchema: "eq",
                        principalTable: "Installation",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_InstallationEvent_JobCorrection_VoidedByCorrectionId",
                        column: x => x.VoidedByCorrectionId,
                        principalSchema: "eq",
                        principalTable: "JobCorrection",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_InstallationEvent_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                    table.ForeignKey(
                        name: "FK_InstallationEvent_RemovedInstallation",
                        column: x => x.RemovedInstallationId,
                        principalSchema: "eq",
                        principalTable: "Installation",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_InstallationEvent_SparePartConditionHistory_SparePartEntryId",
                        column: x => x.SparePartEntryId,
                        principalSchema: "eq",
                        principalTable: "SparePartConditionHistory",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_InstallationEvent_UserProfile_RecordedByProfileId",
                        column: x => x.RecordedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "ReplacementLine",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PartPositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Mode = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    ExpectedCurrentInstallationId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RemovedQuantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: true),
                    RemovedItemKnown = table.Column<bool>(type: "bit", nullable: false),
                    RemovedItemDescription = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RemovedItemSerial = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ItemDescription = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Manufacturer = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ModelOrPartNumber = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    SerialNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Quantity = table.Column<decimal>(type: "decimal(12,3)", precision: 12, scale: 3, nullable: false),
                    Uom = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    ReplacedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    ConditionRemarks = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    InstallationEventId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CommittedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ReplacementLine", x => x.Id);
                    table.CheckConstraint("CK_ReplacementLine_Mode", "[Mode] IN ('full', 'partial')");
                    table.CheckConstraint("CK_ReplacementLine_Quantity", "[Quantity] > 0");
                    table.CheckConstraint("CK_ReplacementLine_State", "[State] IN ('committed', 'voided')");
                    table.ForeignKey(
                        name: "FK_ReplacementLine_InstallationEvent_InstallationEventId",
                        column: x => x.InstallationEventId,
                        principalSchema: "eq",
                        principalTable: "InstallationEvent",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ReplacementLine_Job_JobId",
                        column: x => x.JobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ReplacementLine_PartPosition_Equipment",
                        columns: x => new { x.PartPositionId, x.EquipmentId },
                        principalSchema: "eq",
                        principalTable: "PartPosition",
                        principalColumns: new[] { "Id", "EquipmentId" });
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditEntry_EquipmentId_Id",
                schema: "eq",
                table: "AuditEntry",
                columns: new[] { "EquipmentId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicyChange_ActorProfileId",
                schema: "eq",
                table: "AccessPolicyChange",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicyChange_RoleCode_FeatureKey_Id",
                schema: "eq",
                table: "AccessPolicyChange",
                columns: new[] { "RoleCode", "FeatureKey", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicyEntry_UpdatedByProfileId",
                schema: "eq",
                table: "AccessPolicyEntry",
                column: "UpdatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicyVersion_UpdatedByProfileId",
                schema: "eq",
                table: "AccessPolicyVersion",
                column: "UpdatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_EqSettings_UpdatedByProfileId",
                schema: "eq",
                table: "EqSettings",
                column: "UpdatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_CreatedByProfileId",
                schema: "eq",
                table: "Equipment",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_CurrentStatusChangeId_Id",
                schema: "eq",
                table: "Equipment",
                columns: new[] { "CurrentStatusChangeId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_EquipmentModelId",
                schema: "eq",
                table: "Equipment",
                column: "EquipmentModelId");

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_EquipmentTypeId_Lifecycle",
                schema: "eq",
                table: "Equipment",
                columns: new[] { "EquipmentTypeId", "Lifecycle" });

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_ModelAssociatedByProfileId",
                schema: "eq",
                table: "Equipment",
                column: "ModelAssociatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_NormalizedCode",
                schema: "eq",
                table: "Equipment",
                column: "NormalizedCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Equipment_RetiredByProfileId",
                schema: "eq",
                table: "Equipment",
                column: "RetiredByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_EquipmentModel_Code",
                schema: "eq",
                table: "EquipmentModel",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EquipmentModel_EquipmentTypeId",
                schema: "eq",
                table: "EquipmentModel",
                column: "EquipmentTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_EquipmentSceneBinding_ActivatedByProfileId",
                schema: "eq",
                table: "EquipmentSceneBinding",
                column: "ActivatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_EquipmentSceneBinding_CreatedByProfileId",
                schema: "eq",
                table: "EquipmentSceneBinding",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_EquipmentSceneBinding_SceneModelVersionId",
                schema: "eq",
                table: "EquipmentSceneBinding",
                column: "SceneModelVersionId");

            migrationBuilder.CreateIndex(
                name: "UX_SceneBinding_OneActive",
                schema: "eq",
                table: "EquipmentSceneBinding",
                column: "EquipmentId",
                unique: true,
                filter: "[Status] = 'active'");

            migrationBuilder.CreateIndex(
                name: "IX_IdempotencyRecord_ExpiresUtc",
                schema: "eq",
                table: "IdempotencyRecord",
                column: "ExpiresUtc");

            migrationBuilder.CreateIndex(
                name: "IX_Installation_ClosedByEventId",
                schema: "eq",
                table: "Installation",
                column: "ClosedByEventId");

            migrationBuilder.CreateIndex(
                name: "IX_Installation_InstalledByEventId",
                schema: "eq",
                table: "Installation",
                column: "InstalledByEventId");

            migrationBuilder.CreateIndex(
                name: "IX_Installation_PartPositionId_EquipmentId",
                schema: "eq",
                table: "Installation",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "UX_Installation_OneOpenSerialized",
                schema: "eq",
                table: "Installation",
                column: "PartPositionId",
                unique: true,
                filter: "[State] = 'open' AND [PositionKind] = 'serialized'");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_InstalledInstallationId",
                schema: "eq",
                table: "InstallationEvent",
                column: "InstalledInstallationId");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_PartPositionId_EquipmentId",
                schema: "eq",
                table: "InstallationEvent",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_PartPositionId_Sequence",
                schema: "eq",
                table: "InstallationEvent",
                columns: new[] { "PartPositionId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_RecordedByProfileId",
                schema: "eq",
                table: "InstallationEvent",
                column: "RecordedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_RemovedInstallationId",
                schema: "eq",
                table: "InstallationEvent",
                column: "RemovedInstallationId");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_ReplacementLineId",
                schema: "eq",
                table: "InstallationEvent",
                column: "ReplacementLineId");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_SparePartEntryId",
                schema: "eq",
                table: "InstallationEvent",
                column: "SparePartEntryId");

            migrationBuilder.CreateIndex(
                name: "IX_InstallationEvent_VoidedByCorrectionId",
                schema: "eq",
                table: "InstallationEvent",
                column: "VoidedByCorrectionId");

            migrationBuilder.CreateIndex(
                name: "IX_Job_CancelledByProfileId",
                schema: "eq",
                table: "Job",
                column: "CancelledByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Job_CompletedByProfileId",
                schema: "eq",
                table: "Job",
                column: "CompletedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Job_CreatedByProfileId",
                schema: "eq",
                table: "Job",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Job_DisplayChangedByProfileId",
                schema: "eq",
                table: "Job",
                column: "DisplayChangedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_Job_EquipmentId_WorkStatus",
                schema: "eq",
                table: "Job",
                columns: new[] { "EquipmentId", "WorkStatus" });

            migrationBuilder.CreateIndex(
                name: "IX_Job_EquipmentTypeCode_WorkStatus",
                schema: "eq",
                table: "Job",
                columns: new[] { "EquipmentTypeCode", "WorkStatus" });

            migrationBuilder.CreateIndex(
                name: "IX_Job_MainInstanceId_EquipmentId",
                schema: "eq",
                table: "Job",
                columns: new[] { "MainInstanceId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_Job_Number",
                schema: "eq",
                table: "Job",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Job_PartPositionId_EquipmentId_SubInstanceId_MainInstanceId",
                schema: "eq",
                table: "Job",
                columns: new[] { "PartPositionId", "EquipmentId", "SubInstanceId", "MainInstanceId" });

            migrationBuilder.CreateIndex(
                name: "IX_Job_SubInstanceId_EquipmentId_MainInstanceId",
                schema: "eq",
                table: "Job",
                columns: new[] { "SubInstanceId", "EquipmentId", "MainInstanceId" });

            migrationBuilder.CreateIndex(
                name: "IX_JobCorrection_ActorProfileId",
                schema: "eq",
                table: "JobCorrection",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_JobCorrection_JobId_Number",
                schema: "eq",
                table: "JobCorrection",
                columns: new[] { "JobId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_JobStatusEvent_ActorProfileId",
                schema: "eq",
                table: "JobStatusEvent",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_JobStatusEvent_JobId_OccurredUtc",
                schema: "eq",
                table: "JobStatusEvent",
                columns: new[] { "JobId", "OccurredUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_MainMechanismDefinition_Code",
                schema: "eq",
                table: "MainMechanismDefinition",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MainMechanismInstance_CreatedByProfileId",
                schema: "eq",
                table: "MainMechanismInstance",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_MainMechanismInstance_EquipmentId_MainDefinitionId",
                schema: "eq",
                table: "MainMechanismInstance",
                columns: new[] { "EquipmentId", "MainDefinitionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MainMechanismInstance_MainDefinitionId",
                schema: "eq",
                table: "MainMechanismInstance",
                column: "MainDefinitionId");

            migrationBuilder.CreateIndex(
                name: "IX_ModelApplicability_SubDefinitionId",
                schema: "eq",
                table: "ModelApplicability",
                column: "SubDefinitionId");

            migrationBuilder.CreateIndex(
                name: "IX_ModelApplicability_UpdatedByProfileId",
                schema: "eq",
                table: "ModelApplicability",
                column: "UpdatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_OperationalStatusChange_EquipmentId_Sequence",
                schema: "eq",
                table: "OperationalStatusChange",
                columns: new[] { "EquipmentId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OperationalStatusChange_RecordedByProfileId",
                schema: "eq",
                table: "OperationalStatusChange",
                column: "RecordedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_OperationalStatusChange_RelatedJobId",
                schema: "eq",
                table: "OperationalStatusChange",
                column: "RelatedJobId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterDefinition_EquipmentModelId",
                schema: "eq",
                table: "ParameterDefinition",
                column: "EquipmentModelId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterGroup_EquipmentModelId",
                schema: "eq",
                table: "ParameterGroup",
                column: "EquipmentModelId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterGroupMember_ParameterCode",
                schema: "eq",
                table: "ParameterGroupMember",
                column: "ParameterCode");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterObservation_EquipmentModelId_ParameterCode",
                schema: "eq",
                table: "ParameterObservation",
                columns: new[] { "EquipmentModelId", "ParameterCode" });

            migrationBuilder.CreateIndex(
                name: "IX_ParameterObservation_ImportBatchId",
                schema: "eq",
                table: "ParameterObservation",
                column: "ImportBatchId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterObservation_ObservationKey",
                schema: "eq",
                table: "ParameterObservation",
                column: "ObservationKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ParameterObservation_ObservedByProfileId",
                schema: "eq",
                table: "ParameterObservation",
                column: "ObservedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterObservation_ParameterCode",
                schema: "eq",
                table: "ParameterObservation",
                column: "ParameterCode");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterValue_DecidedByProfileId",
                schema: "eq",
                table: "ParameterValue",
                column: "DecidedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_ParameterValue_SelectedObservationId",
                schema: "eq",
                table: "ParameterValue",
                column: "SelectedObservationId");

            migrationBuilder.CreateIndex(
                name: "UX_ParameterValue_Current",
                schema: "eq",
                table: "ParameterValue",
                columns: new[] { "ParameterCode", "ScopeType", "ScopeId" },
                unique: true,
                filter: "[IsCurrent] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_ConfirmedByProfileId",
                schema: "eq",
                table: "PartPosition",
                column: "ConfirmedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_CreatedByProfileId",
                schema: "eq",
                table: "PartPosition",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_EquipmentId_SemanticKey",
                schema: "eq",
                table: "PartPosition",
                columns: new[] { "EquipmentId", "SemanticKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_PositionTemplateId",
                schema: "eq",
                table: "PartPosition",
                column: "PositionTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_SparePartTypeId",
                schema: "eq",
                table: "PartPosition",
                column: "SparePartTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_SubInstanceId_EquipmentId_MainInstanceId",
                schema: "eq",
                table: "PartPosition",
                columns: new[] { "SubInstanceId", "EquipmentId", "MainInstanceId" });

            migrationBuilder.CreateIndex(
                name: "IX_PositionTemplate_EquipmentModelId_SemanticKey",
                schema: "eq",
                table: "PositionTemplate",
                columns: new[] { "EquipmentModelId", "SemanticKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PositionTemplate_SparePartTypeId",
                schema: "eq",
                table: "PositionTemplate",
                column: "SparePartTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_PositionTemplate_SubDefinitionId",
                schema: "eq",
                table: "PositionTemplate",
                column: "SubDefinitionId");

            migrationBuilder.CreateIndex(
                name: "IX_ReferenceImportBatch_Kind_CompletedUtc",
                schema: "eq",
                table: "ReferenceImportBatch",
                columns: new[] { "Kind", "CompletedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_ReplacementLine_InstallationEventId",
                schema: "eq",
                table: "ReplacementLine",
                column: "InstallationEventId");

            migrationBuilder.CreateIndex(
                name: "IX_ReplacementLine_JobId_PartPositionId",
                schema: "eq",
                table: "ReplacementLine",
                columns: new[] { "JobId", "PartPositionId" },
                unique: true,
                filter: "[State] = 'committed'");

            migrationBuilder.CreateIndex(
                name: "IX_ReplacementLine_PartPositionId_EquipmentId",
                schema: "eq",
                table: "ReplacementLine",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SceneBindingEntry_BindingId_EquipmentId",
                schema: "eq",
                table: "SceneBindingEntry",
                columns: new[] { "BindingId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SceneBindingEntry_BindingId_NodeKey",
                schema: "eq",
                table: "SceneBindingEntry",
                columns: new[] { "BindingId", "NodeKey" },
                unique: true,
                filter: "[NodeKey] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SceneBindingEntry_BindingId_PartPositionId",
                schema: "eq",
                table: "SceneBindingEntry",
                columns: new[] { "BindingId", "PartPositionId" },
                unique: true,
                filter: "[PartPositionId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SceneBindingEntry_PartPositionId_EquipmentId",
                schema: "eq",
                table: "SceneBindingEntry",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SceneBindingEntry_SubInstanceId_EquipmentId",
                schema: "eq",
                table: "SceneBindingEntry",
                columns: new[] { "SubInstanceId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SceneModel_Code",
                schema: "eq",
                table: "SceneModel",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SceneModel_EquipmentModelId",
                schema: "eq",
                table: "SceneModel",
                column: "EquipmentModelId");

            migrationBuilder.CreateIndex(
                name: "IX_SceneModelVersion_SceneModelId_Version",
                schema: "eq",
                table: "SceneModelVersion",
                columns: new[] { "SceneModelId", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SceneModelVersion_ValidatedByProfileId",
                schema: "eq",
                table: "SceneModelVersion",
                column: "ValidatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartCondition_CurrentInstallationId",
                schema: "eq",
                table: "SparePartCondition",
                column: "CurrentInstallationId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartCondition_PartPositionId_EquipmentId",
                schema: "eq",
                table: "SparePartCondition",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SparePartCondition_UpdatedByProfileId",
                schema: "eq",
                table: "SparePartCondition",
                column: "UpdatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartConditionHistory_ActorProfileId",
                schema: "eq",
                table: "SparePartConditionHistory",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartConditionHistory_JobCorrectionId",
                schema: "eq",
                table: "SparePartConditionHistory",
                column: "JobCorrectionId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartConditionHistory_JobId",
                schema: "eq",
                table: "SparePartConditionHistory",
                column: "JobId");

            migrationBuilder.CreateIndex(
                name: "IX_SparePartConditionHistory_PartPositionId_EquipmentId",
                schema: "eq",
                table: "SparePartConditionHistory",
                columns: new[] { "PartPositionId", "EquipmentId" });

            migrationBuilder.CreateIndex(
                name: "IX_SparePartConditionHistory_PartPositionId_Revision",
                schema: "eq",
                table: "SparePartConditionHistory",
                columns: new[] { "PartPositionId", "Revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SparePartType_Code",
                schema: "eq",
                table: "SparePartType",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismDefinition_Code",
                schema: "eq",
                table: "SubMechanismDefinition",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismDefinition_MainDefinitionId",
                schema: "eq",
                table: "SubMechanismDefinition",
                column: "MainDefinitionId");

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismInstance_CreatedByProfileId",
                schema: "eq",
                table: "SubMechanismInstance",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismInstance_EquipmentId_SubDefinitionId",
                schema: "eq",
                table: "SubMechanismInstance",
                columns: new[] { "EquipmentId", "SubDefinitionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismInstance_MainInstanceId_EquipmentId_MainDefinitionId",
                schema: "eq",
                table: "SubMechanismInstance",
                columns: new[] { "MainInstanceId", "EquipmentId", "MainDefinitionId" });

            migrationBuilder.CreateIndex(
                name: "IX_SubMechanismInstance_SubDefinitionId_MainDefinitionId",
                schema: "eq",
                table: "SubMechanismInstance",
                columns: new[] { "SubDefinitionId", "MainDefinitionId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Equipment_CurrentStatusChange",
                schema: "eq",
                table: "Equipment",
                columns: new[] { "CurrentStatusChangeId", "Id" },
                principalSchema: "eq",
                principalTable: "OperationalStatusChange",
                principalColumns: new[] { "Id", "EquipmentId" });

            migrationBuilder.AddForeignKey(
                name: "FK_Installation_ClosedByEvent",
                schema: "eq",
                table: "Installation",
                column: "ClosedByEventId",
                principalSchema: "eq",
                principalTable: "InstallationEvent",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Installation_InstalledByEvent",
                schema: "eq",
                table: "Installation",
                column: "InstalledByEventId",
                principalSchema: "eq",
                principalTable: "InstallationEvent",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_InstallationEvent_ReplacementLine",
                schema: "eq",
                table: "InstallationEvent",
                column: "ReplacementLineId",
                principalSchema: "eq",
                principalTable: "ReplacementLine",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Equipment_CurrentStatusChange",
                schema: "eq",
                table: "Equipment");

            migrationBuilder.DropForeignKey(
                name: "FK_Equipment_EquipmentModel_EquipmentModelId",
                schema: "eq",
                table: "Equipment");

            migrationBuilder.DropForeignKey(
                name: "FK_PositionTemplate_EquipmentModel_EquipmentModelId",
                schema: "eq",
                table: "PositionTemplate");

            migrationBuilder.DropForeignKey(
                name: "FK_Equipment_EquipmentType_EquipmentTypeId",
                schema: "eq",
                table: "Equipment");

            migrationBuilder.DropForeignKey(
                name: "FK_Job_EquipmentType_EquipmentTypeCode",
                schema: "eq",
                table: "Job");

            migrationBuilder.DropForeignKey(
                name: "FK_Job_Equipment_EquipmentId",
                schema: "eq",
                table: "Job");

            migrationBuilder.DropForeignKey(
                name: "FK_MainMechanismInstance_Equipment_EquipmentId",
                schema: "eq",
                table: "MainMechanismInstance");

            migrationBuilder.DropForeignKey(
                name: "FK_PartPosition_Equipment_EquipmentId",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropForeignKey(
                name: "FK_SubMechanismInstance_Equipment_EquipmentId",
                schema: "eq",
                table: "SubMechanismInstance");

            migrationBuilder.DropForeignKey(
                name: "FK_Installation_ClosedByEvent",
                schema: "eq",
                table: "Installation");

            migrationBuilder.DropForeignKey(
                name: "FK_Installation_InstalledByEvent",
                schema: "eq",
                table: "Installation");

            migrationBuilder.DropForeignKey(
                name: "FK_ReplacementLine_InstallationEvent_InstallationEventId",
                schema: "eq",
                table: "ReplacementLine");

            migrationBuilder.DropTable(
                name: "AccessPolicyChange",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "AccessPolicyEntry",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "AccessPolicyVersion",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "EqSettings",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "IdempotencyRecord",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "JobStatusEvent",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ModelApplicability",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterGroupMember",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterGroupTarget",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterObservationSource",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterValue",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SceneBindingEntry",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SceneNode",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SparePartCondition",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterGroup",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterObservation",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "EquipmentSceneBinding",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ParameterDefinition",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ReferenceImportBatch",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SceneModelVersion",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SceneModel",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "OperationalStatusChange",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "EquipmentModel",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "EquipmentType",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "Equipment",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "InstallationEvent",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "Installation",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "ReplacementLine",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SparePartConditionHistory",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "JobCorrection",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "Job",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "PartPosition",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "PositionTemplate",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SubMechanismInstance",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SparePartType",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "MainMechanismInstance",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "SubMechanismDefinition",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "MainMechanismDefinition",
                schema: "eq");

            migrationBuilder.DropIndex(
                name: "IX_AuditEntry_EquipmentId_Id",
                schema: "eq",
                table: "AuditEntry");

            migrationBuilder.DropSequence(
                name: "JobNumber",
                schema: "eq");
        }
    }
}
