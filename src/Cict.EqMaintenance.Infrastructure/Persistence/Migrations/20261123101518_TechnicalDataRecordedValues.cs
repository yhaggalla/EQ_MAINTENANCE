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
