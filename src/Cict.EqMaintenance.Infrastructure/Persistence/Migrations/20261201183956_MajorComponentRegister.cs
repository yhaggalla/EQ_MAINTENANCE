using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MajorComponentRegister : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint("CK_ImportBatch_Kind", "ReferenceImportBatch", "eq");
            migrationBuilder.AddCheckConstraint("CK_ImportBatch_Kind", "ReferenceImportBatch",
                "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings', 'qcWorkbook')", "eq");
            migrationBuilder.DropCheckConstraint(
                name: "CK_PartPosition_SparePart",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.AddColumn<string>(
                name: "ComponentAnchorKey",
                schema: "eq",
                table: "PartPosition",
                type: "varchar(128)",
                unicode: false,
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ComponentIdentity",
                schema: "eq",
                table: "PartPosition",
                type: "varchar(64)",
                unicode: false,
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ComponentLifeMonths",
                schema: "eq",
                table: "PartPosition",
                type: "decimal(8,3)",
                precision: 8,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ComponentQuantity",
                schema: "eq",
                table: "PartPosition",
                type: "decimal(12,3)",
                precision: 12,
                scale: 3,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ComponentSpecification",
                schema: "eq",
                table: "PartPosition",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "ComponentWorkbookDueOn",
                schema: "eq",
                table: "PartPosition",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "ComponentWorkbookReplacedOn",
                schema: "eq",
                table: "PartPosition",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ComponentWorkbookRow",
                schema: "eq",
                table: "PartPosition",
                type: "int",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ComponentGroup",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EquipmentTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ParentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    NormalizedName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Level = table.Column<int>(type: "int", nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    LegacySubCode = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: true),
                    AnchorKey = table.Column<string>(type: "varchar(128)", unicode: false, maxLength: 128, nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ComponentGroup", x => x.Id);
                    table.CheckConstraint("CK_ComponentGroup_Level", "([Level] = 1 AND [ParentId] IS NULL) OR ([Level] IN (2, 3) AND [ParentId] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_ComponentGroup_ComponentGroup_ParentId",
                        column: x => x.ParentId,
                        principalSchema: "eq",
                        principalTable: "ComponentGroup",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ComponentGroup_EquipmentType_EquipmentTypeId",
                        column: x => x.EquipmentTypeId,
                        principalSchema: "eq",
                        principalTable: "EquipmentType",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition",
                column: "ComponentSubAssemblyId");

            migrationBuilder.CreateIndex(
                name: "IX_PartPosition_EquipmentId_ComponentSubAssemblyId_ComponentIdentity",
                schema: "eq",
                table: "PartPosition",
                columns: new[] { "EquipmentId", "ComponentSubAssemblyId", "ComponentIdentity" },
                unique: true,
                filter: "[ComponentSubAssemblyId] IS NOT NULL AND [ComponentIdentity] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PartPosition_SparePart",
                schema: "eq",
                table: "PartPosition",
                sql: "[IsMajorSparePart] = 0 OR [SparePartTypeId] IS NOT NULL OR [ComponentSubAssemblyId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ComponentGroup_EquipmentTypeId_Level_ParentId_NormalizedName",
                schema: "eq",
                table: "ComponentGroup",
                columns: new[] { "EquipmentTypeId", "Level", "ParentId", "NormalizedName" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ComponentGroup_ParentId",
                schema: "eq",
                table: "ComponentGroup",
                column: "ParentId");

            migrationBuilder.AddForeignKey(
                name: "FK_PartPosition_ComponentGroup_ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition",
                column: "ComponentSubAssemblyId",
                principalSchema: "eq",
                principalTable: "ComponentGroup",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF EXISTS (SELECT 1 FROM eq.ReferenceImportBatch WHERE Kind = 'qcWorkbook') OR EXISTS (SELECT 1 FROM eq.PartPosition WHERE ComponentSubAssemblyId IS NOT NULL) OR EXISTS (SELECT 1 FROM eq.ComponentGroup) THROW 50001, 'Cannot roll back a populated major component register. Restore the pre-migration backup instead.', 1;");
            migrationBuilder.DropCheckConstraint("CK_ImportBatch_Kind", "ReferenceImportBatch", "eq");
            migrationBuilder.AddCheckConstraint("CK_ImportBatch_Kind", "ReferenceImportBatch",
                "[Kind] IN ('mechanisms', 'equipmentTypes', 'parameters', 'sceneVersion', 'fixtures', 'drawings')", "eq");
            migrationBuilder.DropForeignKey(
                name: "FK_PartPosition_ComponentGroup_ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropTable(
                name: "ComponentGroup",
                schema: "eq");

            migrationBuilder.DropIndex(
                name: "IX_PartPosition_ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropIndex(
                name: "IX_PartPosition_EquipmentId_ComponentSubAssemblyId_ComponentIdentity",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropCheckConstraint(
                name: "CK_PartPosition_SparePart",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentAnchorKey",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentIdentity",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentLifeMonths",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentQuantity",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentSpecification",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentSubAssemblyId",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentWorkbookDueOn",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentWorkbookReplacedOn",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.DropColumn(
                name: "ComponentWorkbookRow",
                schema: "eq",
                table: "PartPosition");

            migrationBuilder.AddCheckConstraint(
                name: "CK_PartPosition_SparePart",
                schema: "eq",
                table: "PartPosition",
                sql: "[IsMajorSparePart] = 0 OR [SparePartTypeId] IS NOT NULL");
        }
    }
}
