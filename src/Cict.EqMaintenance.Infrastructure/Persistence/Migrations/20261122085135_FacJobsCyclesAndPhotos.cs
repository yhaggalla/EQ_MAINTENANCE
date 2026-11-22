using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class FacJobsCyclesAndPhotos : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence(
                name: "FacJobNumber",
                schema: "eq");

            migrationBuilder.CreateTable(
                name: "FacDataVersion",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    Version = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacDataVersion", x => x.Id);
                    table.CheckConstraint("CK_FacDataVersion_Single", "[Id] = 1");
                });

            migrationBuilder.CreateTable(
                name: "FacDiscipline",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacDiscipline", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "FacFrequency",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    IntervalMonths = table.Column<int>(type: "int", nullable: true),
                    IntervalDays = table.Column<int>(type: "int", nullable: true),
                    CycleBasis = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacFrequency", x => x.Id);
                    table.CheckConstraint("CK_FacFrequency_Basis", "[CycleBasis] IN ('rolling', 'period')");
                    table.CheckConstraint("CK_FacFrequency_Interval", "([Kind] = 'interval' AND (([IntervalMonths] > 0 AND [IntervalDays] IS NULL) OR ([IntervalDays] > 0 AND [IntervalMonths] IS NULL))) OR ([Kind] <> 'interval' AND [IntervalMonths] IS NULL AND [IntervalDays] IS NULL)");
                    table.CheckConstraint("CK_FacFrequency_Kind", "[Kind] IN ('interval', 'runningHours', 'asRequired')");
                    table.CheckConstraint("CK_FacFrequency_Period", "[CycleBasis] = 'rolling' OR ([Kind] = 'interval' AND [IntervalDays] IN (1, 7))");
                });

            migrationBuilder.CreateTable(
                name: "FacImportBatch",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceKind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    SourceFileSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    SheetSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    SchemaVersion = table.Column<int>(type: "int", nullable: false),
                    PreviewHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    CountsJson = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    ResolutionsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ConfirmedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ConfirmedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacImportBatch", x => x.Id);
                    table.CheckConstraint("CK_FacImportBatch_Source", "[SourceKind] IN ('bundledReference', 'uploadedJson')");
                    table.ForeignKey(
                        name: "FK_FacImportBatch_UserProfile_ConfirmedByProfileId",
                        column: x => x.ConfirmedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacJobType",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "varchar(32)", unicode: false, maxLength: 32, nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Icon = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacJobType", x => x.Id);
                    table.CheckConstraint("CK_FacJobType_Icon", "[Icon] IN ('inspection', 'service', 'generic')");
                });

            migrationBuilder.CreateTable(
                name: "FacSettings",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false),
                    DueSoonDays = table.Column<int>(type: "int", nullable: false),
                    DashboardRefreshSeconds = table.Column<int>(type: "int", nullable: false),
                    DashboardScrollPixelsPerSecond = table.Column<int>(type: "int", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacSettings", x => x.Id);
                    table.CheckConstraint("CK_FacSettings_Ranges", "[DueSoonDays] BETWEEN 1 AND 60 AND [DashboardRefreshSeconds] BETWEEN 30 AND 600 AND [DashboardScrollPixelsPerSecond] BETWEEN 5 AND 80");
                    table.CheckConstraint("CK_FacSettings_Single", "[Id] = 1");
                });

            migrationBuilder.CreateTable(
                name: "FacUpload",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Purpose = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    UploaderProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StorageKey = table.Column<string>(type: "varchar(400)", unicode: false, maxLength: 400, nullable: false),
                    ThumbStorageKey = table.Column<string>(type: "varchar(400)", unicode: false, maxLength: 400, nullable: true),
                    Sha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    ThumbSha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    ContentType = table.Column<string>(type: "varchar(100)", unicode: false, maxLength: 100, nullable: false),
                    Bytes = table.Column<long>(type: "bigint", nullable: false),
                    ThumbBytes = table.Column<long>(type: "bigint", nullable: true),
                    Width = table.Column<int>(type: "int", nullable: true),
                    Height = table.Column<int>(type: "int", nullable: true),
                    OriginalFileName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ExpiresUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ConsumedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacUpload", x => x.Id);
                    table.CheckConstraint("CK_FacUpload_Purpose", "[Purpose] IN ('photo', 'importJson')");
                    table.ForeignKey(
                        name: "FK_FacUpload_UserProfile_UploaderProfileId",
                        column: x => x.UploaderProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacCorrection",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacCycleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ItemsJson = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacCorrection", x => x.Id);
                    table.CheckConstraint("CK_FacCorrection_Reason", "LEN([Reason]) > 0");
                    table.ForeignKey(
                        name: "FK_FacCorrection_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacCycle",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Basis = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    PeriodStart = table.Column<DateOnly>(type: "date", nullable: true),
                    PeriodEnd = table.Column<DateOnly>(type: "date", nullable: true),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: true),
                    DueBasis = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    IntervalMonths = table.Column<int>(type: "int", nullable: true),
                    IntervalDays = table.Column<int>(type: "int", nullable: true),
                    TargetQuantity = table.Column<int>(type: "int", nullable: false),
                    CompletedQuantity = table.Column<int>(type: "int", nullable: false),
                    WorkState = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    CompletedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    CompletedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    CompletedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpenedReason = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    OpenedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    VoidedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    VoidedReason = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacCycle", x => x.Id);
                    table.CheckConstraint("CK_FacCycle_Basis", "[Basis] IN ('rolling', 'period')");
                    table.CheckConstraint("CK_FacCycle_Completed", "([WorkState] = 'completed' AND [CompletedOn] IS NOT NULL AND [CompletedQuantity] = [TargetQuantity]) OR ([WorkState] <> 'completed' AND [CompletedOn] IS NULL)");
                    table.CheckConstraint("CK_FacCycle_Due", "([DueBasis] = 'none' AND [DueOn] IS NULL) OR ([DueBasis] <> 'none' AND [DueOn] IS NOT NULL)");
                    table.CheckConstraint("CK_FacCycle_DueBasis", "[DueBasis] IN ('lastDonePlusInterval', 'period', 'enteredAtCompletion', 'adminEntered', 'none')");
                    table.CheckConstraint("CK_FacCycle_Opened", "[OpenedReason] IN ('jobCreated', 'import', 'previousCompleted', 'periodFirstUpdate', 'importRerun', 'adminCorrection', 'reactivated')");
                    table.CheckConstraint("CK_FacCycle_Period", "([Basis] = 'period' AND [PeriodStart] IS NOT NULL AND [PeriodEnd] >= [PeriodStart]) OR ([Basis] = 'rolling' AND [PeriodStart] IS NULL AND [PeriodEnd] IS NULL)");
                    table.CheckConstraint("CK_FacCycle_Quantity", "[TargetQuantity] >= 1 AND [CompletedQuantity] >= 0 AND [CompletedQuantity] <= [TargetQuantity]");
                    table.CheckConstraint("CK_FacCycle_Voided", "([WorkState] = 'voided' AND [VoidedUtc] IS NOT NULL) OR ([WorkState] <> 'voided' AND [VoidedUtc] IS NULL)");
                    table.CheckConstraint("CK_FacCycle_WorkState", "[WorkState] IN ('pending', 'inProgress', 'completed', 'voided')");
                    table.ForeignKey(
                        name: "FK_FacCycle_UserProfile_CompletedByProfileId",
                        column: x => x.CompletedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacHoldEvent",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OccurredUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacHoldEvent", x => x.Id);
                    table.CheckConstraint("CK_FacHoldEvent_Kind", "[Kind] IN ('hold', 'release')");
                    table.CheckConstraint("CK_FacHoldEvent_Reason", "[Kind] = 'release' OR LEN([Reason]) > 0");
                    table.ForeignKey(
                        name: "FK_FacHoldEvent_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacJob",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Number = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    DisciplineId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    FrequencyId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Quantity = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    PicProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PicName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Mode = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: true),
                    OpeningLastDoneOn = table.Column<DateOnly>(type: "date", nullable: true),
                    LastDoneOn = table.Column<DateOnly>(type: "date", nullable: true),
                    JobPictureId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Remarks = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    IsOnHold = table.Column<bool>(type: "bit", nullable: false),
                    HoldReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    HeldSinceUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    HeldByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DataOrigin = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ImportBatchId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SourceRow = table.Column<int>(type: "int", nullable: true),
                    SourceSplitIndex = table.Column<int>(type: "int", nullable: true),
                    ImportedValuesHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: true),
                    ShowOnDashboard = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    DisplayChangedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    DisplayChangedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    StatusChangedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    DeactivatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    DeactivatedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DeactivatedReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ClosedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    SourceSplitKey = table.Column<int>(type: "int", nullable: false, computedColumnSql: "ISNULL([SourceSplitIndex], -1)", stored: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacJob", x => x.Id);
                    table.CheckConstraint("CK_FacJob_Hold", "([IsOnHold] = 1 AND [HoldReason] IS NOT NULL AND [HeldSinceUtc] IS NOT NULL) OR ([IsOnHold] = 0 AND [HoldReason] IS NULL AND [HeldSinceUtc] IS NULL AND [HeldByProfileId] IS NULL)");
                    table.CheckConstraint("CK_FacJob_ImportKey", "([DataOrigin] = 'facImport' AND [SourceRow] IS NOT NULL AND [ImportBatchId] IS NOT NULL) OR ([DataOrigin] <> 'facImport' AND [SourceRow] IS NULL)");
                    table.CheckConstraint("CK_FacJob_Kind", "[Kind] IN ('recurring', 'oneTime', 'continuous')");
                    table.CheckConstraint("CK_FacJob_Mode", "[Mode] IS NULL OR [Mode] IN ('inHouse', 'outsource')");
                    table.CheckConstraint("CK_FacJob_Origin", "[DataOrigin] IN ('facImport', 'user', 'developmentFixture')");
                    table.CheckConstraint("CK_FacJob_Pic", "[PicProfileId] IS NULL OR [PicName] IS NULL");
                    table.CheckConstraint("CK_FacJob_Quantity", "[Quantity] >= 1 AND [Quantity] <= 1000000");
                    table.CheckConstraint("CK_FacJob_State", "[State] IN ('active', 'closed', 'deactivated')");
                    table.ForeignKey(
                        name: "FK_FacJob_FacDiscipline_DisciplineId",
                        column: x => x.DisciplineId,
                        principalSchema: "eq",
                        principalTable: "FacDiscipline",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacJob_FacFrequency_FrequencyId",
                        column: x => x.FrequencyId,
                        principalSchema: "eq",
                        principalTable: "FacFrequency",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacJob_FacImportBatch_ImportBatchId",
                        column: x => x.ImportBatchId,
                        principalSchema: "eq",
                        principalTable: "FacImportBatch",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacJob_FacJobType_TypeId",
                        column: x => x.TypeId,
                        principalSchema: "eq",
                        principalTable: "FacJobType",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacJob_UserProfile_CreatedByProfileId",
                        column: x => x.CreatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_FacJob_UserProfile_DeactivatedByProfileId",
                        column: x => x.DeactivatedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_FacJob_UserProfile_DisplayChangedByProfileId",
                        column: x => x.DisplayChangedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_FacJob_UserProfile_HeldByProfileId",
                        column: x => x.HeldByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_FacJob_UserProfile_PicProfileId",
                        column: x => x.PicProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacProgressUpdate",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacCycleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Ordinal = table.Column<int>(type: "int", nullable: false),
                    Kind = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    Quantity = table.Column<int>(type: "int", nullable: false),
                    WorkDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CompletesCycle = table.Column<bool>(type: "bit", nullable: false),
                    State = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    ActorProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RecordedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    IdempotencyKey = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: true),
                    UndoneUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    FacCorrectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PhotoCount = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacProgressUpdate", x => x.Id);
                    table.CheckConstraint("CK_FacProgressUpdate_Actor", "[ActorProfileId] IS NOT NULL OR [Kind] = 'importOpening'");
                    table.CheckConstraint("CK_FacProgressUpdate_Kind", "[Kind] IN ('progress', 'doneToday', 'doneThisWeek', 'importOpening')");
                    table.CheckConstraint("CK_FacProgressUpdate_Ordinal", "[Ordinal] >= 1");
                    table.CheckConstraint("CK_FacProgressUpdate_Photos", "[PhotoCount] BETWEEN 0 AND 5");
                    table.CheckConstraint("CK_FacProgressUpdate_Quantity", "[Quantity] >= 1 OR ([Quantity] = 0 AND [CompletesCycle] = 1)");
                    table.CheckConstraint("CK_FacProgressUpdate_State", "[State] IN ('active', 'undone', 'voidedByCorrection', 'voidedByImport')");
                    table.ForeignKey(
                        name: "FK_FacProgressUpdate_FacCorrection_FacCorrectionId",
                        column: x => x.FacCorrectionId,
                        principalSchema: "eq",
                        principalTable: "FacCorrection",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacProgressUpdate_FacCycle_FacCycleId",
                        column: x => x.FacCycleId,
                        principalSchema: "eq",
                        principalTable: "FacCycle",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacProgressUpdate_FacJob_FacJobId",
                        column: x => x.FacJobId,
                        principalSchema: "eq",
                        principalTable: "FacJob",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacProgressUpdate_UserProfile_ActorProfileId",
                        column: x => x.ActorProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "FacPhoto",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    FacJobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Purpose = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    FacProgressUpdateId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ThumbnailDocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Width = table.Column<int>(type: "int", nullable: false),
                    Height = table.Column<int>(type: "int", nullable: false),
                    Bytes = table.Column<long>(type: "bigint", nullable: false),
                    UploadedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UploadedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    RemovedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RemovedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    RemovedReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FacPhoto", x => x.Id);
                    table.CheckConstraint("CK_FacPhoto_Purpose", "[Purpose] IN ('jobPicture', 'completion')");
                    table.CheckConstraint("CK_FacPhoto_Removed", "([State] = 'removed' AND [RemovedUtc] IS NOT NULL AND [RemovedByProfileId] IS NOT NULL AND [RemovedReason] IS NOT NULL) OR ([State] <> 'removed' AND [RemovedUtc] IS NULL)");
                    table.CheckConstraint("CK_FacPhoto_State", "[State] IN ('active', 'replaced', 'removed')");
                    table.CheckConstraint("CK_FacPhoto_Update", "([Purpose] = 'completion' AND [FacProgressUpdateId] IS NOT NULL) OR ([Purpose] = 'jobPicture' AND [FacProgressUpdateId] IS NULL)");
                    table.ForeignKey(
                        name: "FK_FacPhoto_Document_DocumentId",
                        column: x => x.DocumentId,
                        principalSchema: "eq",
                        principalTable: "Document",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacPhoto_Document_ThumbnailDocumentId",
                        column: x => x.ThumbnailDocumentId,
                        principalSchema: "eq",
                        principalTable: "Document",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacPhoto_FacJob_FacJobId",
                        column: x => x.FacJobId,
                        principalSchema: "eq",
                        principalTable: "FacJob",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacPhoto_FacProgressUpdate_FacProgressUpdateId",
                        column: x => x.FacProgressUpdateId,
                        principalSchema: "eq",
                        principalTable: "FacProgressUpdate",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_FacPhoto_UserProfile_RemovedByProfileId",
                        column: x => x.RemovedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_FacPhoto_UserProfile_UploadedByProfileId",
                        column: x => x.UploadedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateIndex(
                name: "IX_FacCorrection_ActorProfileId",
                schema: "eq",
                table: "FacCorrection",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacCorrection_FacCycleId",
                schema: "eq",
                table: "FacCorrection",
                column: "FacCycleId");

            migrationBuilder.CreateIndex(
                name: "IX_FacCorrection_FacJobId_OccurredUtc",
                schema: "eq",
                table: "FacCorrection",
                columns: new[] { "FacJobId", "OccurredUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FacCycle_CompletedByProfileId",
                schema: "eq",
                table: "FacCycle",
                column: "CompletedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacCycle_FacJobId_Sequence",
                schema: "eq",
                table: "FacCycle",
                columns: new[] { "FacJobId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacCycle_WorkState_CompletedOn",
                schema: "eq",
                table: "FacCycle",
                columns: new[] { "WorkState", "CompletedOn" });

            migrationBuilder.CreateIndex(
                name: "UX_FacCycle_OneOpenRolling",
                schema: "eq",
                table: "FacCycle",
                column: "FacJobId",
                unique: true,
                filter: "[Basis] = 'rolling' AND [WorkState] IN ('pending', 'inProgress')");

            migrationBuilder.CreateIndex(
                name: "UX_FacCycle_Period",
                schema: "eq",
                table: "FacCycle",
                columns: new[] { "FacJobId", "PeriodStart" },
                unique: true,
                filter: "[Basis] = 'period' AND [WorkState] <> 'voided'");

            migrationBuilder.CreateIndex(
                name: "IX_FacDiscipline_Code",
                schema: "eq",
                table: "FacDiscipline",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacFrequency_Code",
                schema: "eq",
                table: "FacFrequency",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacHoldEvent_ActorProfileId",
                schema: "eq",
                table: "FacHoldEvent",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacHoldEvent_FacJobId_OccurredUtc",
                schema: "eq",
                table: "FacHoldEvent",
                columns: new[] { "FacJobId", "OccurredUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FacImportBatch_ConfirmedByProfileId",
                schema: "eq",
                table: "FacImportBatch",
                column: "ConfirmedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_CreatedByProfileId",
                schema: "eq",
                table: "FacJob",
                column: "CreatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_DeactivatedByProfileId",
                schema: "eq",
                table: "FacJob",
                column: "DeactivatedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_DisciplineId",
                schema: "eq",
                table: "FacJob",
                column: "DisciplineId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_DisplayChangedByProfileId",
                schema: "eq",
                table: "FacJob",
                column: "DisplayChangedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_FrequencyId",
                schema: "eq",
                table: "FacJob",
                column: "FrequencyId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_HeldByProfileId",
                schema: "eq",
                table: "FacJob",
                column: "HeldByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_ImportBatchId",
                schema: "eq",
                table: "FacJob",
                column: "ImportBatchId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_JobPictureId",
                schema: "eq",
                table: "FacJob",
                column: "JobPictureId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_Number",
                schema: "eq",
                table: "FacJob",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_PicProfileId",
                schema: "eq",
                table: "FacJob",
                column: "PicProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_State_DisciplineId",
                schema: "eq",
                table: "FacJob",
                columns: new[] { "State", "DisciplineId" });

            migrationBuilder.CreateIndex(
                name: "IX_FacJob_TypeId",
                schema: "eq",
                table: "FacJob",
                column: "TypeId");

            migrationBuilder.CreateIndex(
                name: "UX_FacJob_ImportKey",
                schema: "eq",
                table: "FacJob",
                columns: new[] { "SourceRow", "SourceSplitKey" },
                unique: true,
                filter: "[DataOrigin] = 'facImport'");

            migrationBuilder.CreateIndex(
                name: "IX_FacJobType_Code",
                schema: "eq",
                table: "FacJobType",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_DocumentId",
                schema: "eq",
                table: "FacPhoto",
                column: "DocumentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_FacJobId_UploadedUtc",
                schema: "eq",
                table: "FacPhoto",
                columns: new[] { "FacJobId", "UploadedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_FacProgressUpdateId",
                schema: "eq",
                table: "FacPhoto",
                column: "FacProgressUpdateId");

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_RemovedByProfileId",
                schema: "eq",
                table: "FacPhoto",
                column: "RemovedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_ThumbnailDocumentId",
                schema: "eq",
                table: "FacPhoto",
                column: "ThumbnailDocumentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacPhoto_UploadedByProfileId",
                schema: "eq",
                table: "FacPhoto",
                column: "UploadedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacProgressUpdate_ActorProfileId",
                schema: "eq",
                table: "FacProgressUpdate",
                column: "ActorProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_FacProgressUpdate_FacCorrectionId",
                schema: "eq",
                table: "FacProgressUpdate",
                column: "FacCorrectionId");

            migrationBuilder.CreateIndex(
                name: "IX_FacProgressUpdate_FacCycleId_State",
                schema: "eq",
                table: "FacProgressUpdate",
                columns: new[] { "FacCycleId", "State" });

            migrationBuilder.CreateIndex(
                name: "IX_FacProgressUpdate_FacJobId_Ordinal",
                schema: "eq",
                table: "FacProgressUpdate",
                columns: new[] { "FacJobId", "Ordinal" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacProgressUpdate_RecordedUtc",
                schema: "eq",
                table: "FacProgressUpdate",
                column: "RecordedUtc");

            migrationBuilder.CreateIndex(
                name: "IX_FacUpload_ConsumedUtc_ExpiresUtc",
                schema: "eq",
                table: "FacUpload",
                columns: new[] { "ConsumedUtc", "ExpiresUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_FacUpload_StorageKey",
                schema: "eq",
                table: "FacUpload",
                column: "StorageKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FacUpload_UploaderProfileId",
                schema: "eq",
                table: "FacUpload",
                column: "UploaderProfileId");

            migrationBuilder.AddForeignKey(
                name: "FK_FacCorrection_FacCycle_FacCycleId",
                schema: "eq",
                table: "FacCorrection",
                column: "FacCycleId",
                principalSchema: "eq",
                principalTable: "FacCycle",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_FacCorrection_FacJob_FacJobId",
                schema: "eq",
                table: "FacCorrection",
                column: "FacJobId",
                principalSchema: "eq",
                principalTable: "FacJob",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_FacCycle_FacJob_FacJobId",
                schema: "eq",
                table: "FacCycle",
                column: "FacJobId",
                principalSchema: "eq",
                principalTable: "FacJob",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_FacHoldEvent_FacJob_FacJobId",
                schema: "eq",
                table: "FacHoldEvent",
                column: "FacJobId",
                principalSchema: "eq",
                principalTable: "FacJob",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_FacJob_FacPhoto_JobPictureId",
                schema: "eq",
                table: "FacJob",
                column: "JobPictureId",
                principalSchema: "eq",
                principalTable: "FacPhoto",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_FacCorrection_FacCycle_FacCycleId",
                schema: "eq",
                table: "FacCorrection");

            migrationBuilder.DropForeignKey(
                name: "FK_FacProgressUpdate_FacCycle_FacCycleId",
                schema: "eq",
                table: "FacProgressUpdate");

            migrationBuilder.DropForeignKey(
                name: "FK_FacCorrection_FacJob_FacJobId",
                schema: "eq",
                table: "FacCorrection");

            migrationBuilder.DropForeignKey(
                name: "FK_FacPhoto_FacJob_FacJobId",
                schema: "eq",
                table: "FacPhoto");

            migrationBuilder.DropForeignKey(
                name: "FK_FacProgressUpdate_FacJob_FacJobId",
                schema: "eq",
                table: "FacProgressUpdate");

            migrationBuilder.DropTable(
                name: "FacDataVersion",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacHoldEvent",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacSettings",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacUpload",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacCycle",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacJob",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacDiscipline",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacFrequency",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacImportBatch",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacJobType",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacPhoto",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacProgressUpdate",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "FacCorrection",
                schema: "eq");

            migrationBuilder.DropSequence(
                name: "FacJobNumber",
                schema: "eq");
        }
    }
}
