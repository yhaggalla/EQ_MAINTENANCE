using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TechnicalDataRecordedValues : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_ParameterValue_Basis",
                schema: "eq",
                table: "ParameterValue");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ParameterValue_Basis",
                schema: "eq",
                table: "ParameterValue",
                sql: "[Basis] IN ('resolvedConflict', 'adminEntered', 'equipmentOverride', 'recordedValue')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Repair-U2ab F5 (D-518): a clear refusal instead of a constraint error while recorded values exist.
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM [eq].[ParameterValue] WHERE [Basis] = 'recordedValue')
                    THROW 50001, 'Cannot roll back recorded technical data values. Restore the pre-migration backup instead.', 1;
                """);
            migrationBuilder.DropCheckConstraint(
                name: "CK_ParameterValue_Basis",
                schema: "eq",
                table: "ParameterValue");

            migrationBuilder.AddCheckConstraint(
                name: "CK_ParameterValue_Basis",
                schema: "eq",
                table: "ParameterValue",
                sql: "[Basis] IN ('resolvedConflict', 'adminEntered', 'equipmentOverride')");
        }
    }
}
