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
