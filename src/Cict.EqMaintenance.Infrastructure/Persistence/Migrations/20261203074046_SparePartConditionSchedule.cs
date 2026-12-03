using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SparePartConditionSchedule : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "CorrectedItemOn",
                schema: "eq",
                table: "SparePartCondition",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "ManualNextReplacementOn",
                schema: "eq",
                table: "SparePartCondition",
                type: "date",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM [eq].[SparePartCondition] WHERE [ManualNextReplacementOn] IS NOT NULL OR [CorrectedItemOn] IS NOT NULL)
                    THROW 50001, 'Cannot roll back saved spare-part replacement or fitted dates. Restore the pre-migration backup instead.', 1;
                """);
            migrationBuilder.DropColumn(
                name: "CorrectedItemOn",
                schema: "eq",
                table: "SparePartCondition");

            migrationBuilder.DropColumn(
                name: "ManualNextReplacementOn",
                schema: "eq",
                table: "SparePartCondition");
        }
    }
}
