using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProtectedDocumentsAndEvidence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch");

            migrationBuilder.CreateTable(
                name: "Document",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Kind = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    OriginalFileName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    StorageKey = table.Column<string>(type: "varchar(400)", unicode: false, maxLength: 400, nullable: false),
                    ContentType = table.Column<string>(type: "varchar(100)", unicode: false, maxLength: 100, nullable: false),
                    ByteLength = table.Column<long>(type: "bigint", nullable: false),
                    Sha256 = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    PageCount = table.Column<int>(type: "int", nullable: true),
                    DrawingNumber = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    Title = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    SourceRelativePath = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    UploadedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ImportBatchId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Document", x => x.Id);
                    table.CheckConstraint("CK_Document_Kind", "[Kind] IN ('sourceDrawing', 'sourceManual', 'referencePhoto', 'workEvidence', 'modelAsset', 'facPhoto', 'facPhotoThumbnail')");
                    table.CheckConstraint("CK_Document_Length", "[ByteLength] > 0");
                    table.CheckConstraint("CK_Document_Origin", "[UploadedByProfileId] IS NOT NULL OR [ImportBatchId] IS NOT NULL");
                    table.CheckConstraint("CK_Document_Sha", "LEN([Sha256]) = 64 AND [Sha256] NOT LIKE '%[^0-9a-f]%'");
                    table.CheckConstraint("CK_Document_State", "[State] IN ('active', 'removed')");
                    table.ForeignKey(
                        name: "FK_Document_ReferenceImportBatch_ImportBatchId",
                        column: x => x.ImportBatchId,
                        principalSchema: "eq",
                        principalTable: "ReferenceImportBatch",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_Document_UserProfile_UploadedByProfileId",
                        column: x => x.UploadedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.CreateTable(
                name: "DocumentLink",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TargetType = table.Column<string>(type: "varchar(24)", unicode: false, maxLength: 24, nullable: false),
                    TargetId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TargetKey = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PdfPage = table.Column<int>(type: "int", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ImportBatchId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DocumentLink", x => x.Id);
                    table.CheckConstraint("CK_DocumentLink_Key", "([TargetType] = 'sceneNode' AND LEN([TargetKey]) > 0) OR ([TargetType] <> 'sceneNode' AND [TargetKey] = '')");
                    table.CheckConstraint("CK_DocumentLink_Page", "[PdfPage] >= 0");
                    table.CheckConstraint("CK_DocumentLink_Target", "[TargetType] IN ('equipmentModel', 'equipment', 'positionTemplate', 'partPosition', 'parameterObservation', 'sceneNode')");
                    table.ForeignKey(
                        name: "FK_DocumentLink_Document_DocumentId",
                        column: x => x.DocumentId,
                        principalSchema: "eq",
                        principalTable: "Document",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_DocumentLink_ReferenceImportBatch_ImportBatchId",
                        column: x => x.ImportBatchId,
                        principalSchema: "eq",
                        principalTable: "ReferenceImportBatch",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateTable(
                name: "JobAttachment",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JobId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ReplacementLineId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Caption = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    UploadedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UploadedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    RemovedByProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RemovedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    RemovedReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobAttachment", x => x.Id);
                    table.CheckConstraint("CK_JobAttachment_Removed", "([State] = 'active' AND [RemovedUtc] IS NULL AND [RemovedByProfileId] IS NULL) OR ([State] = 'removed' AND [RemovedUtc] IS NOT NULL AND [RemovedByProfileId] IS NOT NULL AND [RemovedReason] IS NOT NULL)");
                    table.CheckConstraint("CK_JobAttachment_State", "[State] IN ('active', 'removed')");
                    table.ForeignKey(
                        name: "FK_JobAttachment_Document_DocumentId",
                        column: x => x.DocumentId,
                        principalSchema: "eq",
                        principalTable: "Document",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_JobAttachment_Job_JobId",
                        column: x => x.JobId,
                        principalSchema: "eq",
                        principalTable: "Job",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_JobAttachment_ReplacementLine_ReplacementLineId",
                        column: x => x.ReplacementLineId,
                        principalSchema: "eq",
                        principalTable: "ReplacementLine",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_JobAttachment_UserProfile_RemovedByProfileId",
                        column: x => x.RemovedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                    table.ForeignKey(
                        name: "FK_JobAttachment_UserProfile_UploadedByProfileId",
                        column: x => x.UploadedByProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId");
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch",
                sql: "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings')");

            migrationBuilder.CreateIndex(
                name: "IX_Document_DrawingNumber",
                schema: "eq",
                table: "Document",
                column: "DrawingNumber");

            migrationBuilder.CreateIndex(
                name: "IX_Document_ImportBatchId",
                schema: "eq",
                table: "Document",
                column: "ImportBatchId");

            migrationBuilder.CreateIndex(
                name: "IX_Document_StorageKey",
                schema: "eq",
                table: "Document",
                column: "StorageKey",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Document_UploadedByProfileId",
                schema: "eq",
                table: "Document",
                column: "UploadedByProfileId");

            migrationBuilder.CreateIndex(
                name: "UX_Document_ReferenceSha",
                schema: "eq",
                table: "Document",
                columns: new[] { "Kind", "Sha256" },
                unique: true,
                filter: "[Kind] IN ('sourceDrawing', 'sourceManual', 'referencePhoto')");

            migrationBuilder.CreateIndex(
                name: "IX_DocumentLink_DocumentId_TargetType_TargetId_TargetKey_PdfPage",
                schema: "eq",
                table: "DocumentLink",
                columns: new[] { "DocumentId", "TargetType", "TargetId", "TargetKey", "PdfPage" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DocumentLink_ImportBatchId",
                schema: "eq",
                table: "DocumentLink",
                column: "ImportBatchId");

            migrationBuilder.CreateIndex(
                name: "IX_DocumentLink_TargetType_TargetId_TargetKey",
                schema: "eq",
                table: "DocumentLink",
                columns: new[] { "TargetType", "TargetId", "TargetKey" });

            migrationBuilder.CreateIndex(
                name: "IX_JobAttachment_DocumentId",
                schema: "eq",
                table: "JobAttachment",
                column: "DocumentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_JobAttachment_JobId_UploadedUtc",
                schema: "eq",
                table: "JobAttachment",
                columns: new[] { "JobId", "UploadedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_JobAttachment_RemovedByProfileId",
                schema: "eq",
                table: "JobAttachment",
                column: "RemovedByProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_JobAttachment_ReplacementLineId",
                schema: "eq",
                table: "JobAttachment",
                column: "ReplacementLineId");

            migrationBuilder.CreateIndex(
                name: "IX_JobAttachment_UploadedByProfileId",
                schema: "eq",
                table: "JobAttachment",
                column: "UploadedByProfileId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DocumentLink",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "JobAttachment",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "Document",
                schema: "eq");

            migrationBuilder.DropCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch",
                sql: "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures')");
        }
    }
}
