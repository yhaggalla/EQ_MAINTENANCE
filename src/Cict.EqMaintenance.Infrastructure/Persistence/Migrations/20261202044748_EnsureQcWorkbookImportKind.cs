using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// U2-C46 / D-464: re-asserts CK_ImportBatch_Kind with 'qcWorkbook'. MajorComponentRegister gained that rule change after it
    /// was first generated, so a database that applied the earlier version kept the old rule and the QC workbook import failed with
    /// "The change violates a data rule". Idempotent: drops the rule if present and adds the final list. No model change.
    /// </summary>
    public partial class EnsureQcWorkbookImportKind : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF OBJECT_ID(N'eq.CK_ImportBatch_Kind', N'C') IS NOT NULL
                    ALTER TABLE [eq].[ReferenceImportBatch] DROP CONSTRAINT [CK_ImportBatch_Kind];
                ALTER TABLE [eq].[ReferenceImportBatch] ADD CONSTRAINT [CK_ImportBatch_Kind]
                    CHECK ([Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings', 'qcWorkbook'));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Nothing to undo: MajorComponentRegister.Down() restores the earlier rule.
        }
    }
}
