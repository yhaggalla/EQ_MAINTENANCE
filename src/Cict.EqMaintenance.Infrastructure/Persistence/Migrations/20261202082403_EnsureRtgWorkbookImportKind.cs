using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EnsureRtgWorkbookImportKind : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF COL_LENGTH(N'eq.PartPosition', N'ComponentManualPage') IS NULL
                    ALTER TABLE [eq].[PartPosition] ADD [ComponentManualPage] nvarchar(200) NULL;
                IF COL_LENGTH(N'eq.PartPosition', N'ComponentWorkbookFittedOn') IS NULL
                    ALTER TABLE [eq].[PartPosition] ADD [ComponentWorkbookFittedOn] date NULL;
                IF OBJECT_ID(N'eq.CK_ImportBatch_Kind', N'C') IS NOT NULL
                    ALTER TABLE [eq].[ReferenceImportBatch] DROP CONSTRAINT [CK_ImportBatch_Kind];
                ALTER TABLE [eq].[ReferenceImportBatch] ADD CONSTRAINT [CK_ImportBatch_Kind]
                    CHECK ([Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings', 'qcWorkbook', 'rtgWorkbook'));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM [eq].[ReferenceImportBatch] WHERE [Kind] = 'rtgWorkbook')
                    THROW 50001, 'Cannot roll back the RTG workbook import. Restore the pre-migration backup instead.', 1;
                -- Repair-U2ab F5 (D-518): the QC import fills the fitted date too (D-505); never drop saved workbook dates or manual pages.
                IF EXISTS (SELECT 1 FROM [eq].[PartPosition] WHERE [ComponentWorkbookFittedOn] IS NOT NULL OR [ComponentManualPage] IS NOT NULL)
                    THROW 50001, 'Cannot roll back saved workbook fitted dates or manual pages. Restore the pre-migration backup instead.', 1;
                """);
            migrationBuilder.DropCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch");

            migrationBuilder.DropColumn(
                name: "ComponentManualPage",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentWorkbookFittedOn",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ImportBatch_Kind",
                schema: "eq",
                table: "ReferenceImportBatch",
                sql: "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings', 'qcWorkbook')");
        }
    }
}
