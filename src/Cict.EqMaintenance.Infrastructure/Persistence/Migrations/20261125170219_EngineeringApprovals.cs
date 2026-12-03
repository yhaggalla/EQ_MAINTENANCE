using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EngineeringApprovals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "EngineeringLevel",
                schema: "eq",
                table: "UserProfile",
                type: "varchar(16)",
                unicode: false,
                maxLength: 16,
                nullable: false,
                defaultValue: "user");

            migrationBuilder.AddColumn<string>(
                name: "EngineeringSection",
                schema: "eq",
                table: "UserProfile",
                type: "varchar(3)",
                unicode: false,
                maxLength: 3,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "HierarchyVersion",
                schema: "eq",
                table: "UserProfile",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.CreateTable(
                name: "ApprovalRequest",
                schema: "eq",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Section = table.Column<string>(type: "varchar(3)", unicode: false, maxLength: 3, nullable: false),
                    Operation = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false),
                    TargetKey = table.Column<string>(type: "varchar(240)", unicode: false, maxLength: 240, nullable: false),
                    TargetId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EquipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    TargetVersion = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Label = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: false),
                    OldJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    RequestedJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    RequestedById = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestedUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    State = table.Column<string>(type: "varchar(16)", unicode: false, maxLength: 16, nullable: false),
                    DecidedById = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DecidedUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    DecisionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ApprovalRequest", x => x.Id);
                    table.CheckConstraint("CK_ApprovalRequest_Decision", "([State] = 'pending' AND [DecidedById] IS NULL AND [DecidedUtc] IS NULL) OR ([State] <> 'pending' AND [DecidedById] IS NOT NULL AND [DecidedUtc] IS NOT NULL AND ([State] NOT IN ('approved', 'rejected') OR [RequestedById] <> [DecidedById]))");
                    table.CheckConstraint("CK_ApprovalRequest_Section", "[Section] IN ('EQ', 'FAC')");
                    table.CheckConstraint("CK_ApprovalRequest_State", "[State] IN ('pending', 'approved', 'rejected', 'withdrawn', 'selfAuthorised')");
                    table.ForeignKey(
                        name: "FK_ApprovalRequest_UserProfile_DecidedById",
                        column: x => x.DecidedById,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ApprovalRequest_UserProfile_RequestedById",
                        column: x => x.RequestedById,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_UserProfile_ActiveEngineeringHod",
                schema: "eq",
                table: "UserProfile",
                column: "EngineeringLevel",
                unique: true,
                filter: "[IsActive] = 1 AND [EngineeringLevel] = 'hod'");

            migrationBuilder.CreateIndex(
                name: "UX_UserProfile_ActiveEngineeringSectionHead",
                schema: "eq",
                table: "UserProfile",
                column: "EngineeringSection",
                unique: true,
                filter: "[IsActive] = 1 AND [EngineeringLevel] = 'sectionHead'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_UserProfile_EngineeringHierarchy",
                schema: "eq",
                table: "UserProfile",
                sql: "([EngineeringSection] IS NULL OR [EngineeringSection] IN ('EQ', 'FAC')) AND ([EngineeringLevel] = 'user' OR ([EngineeringLevel] IN ('sectionHead', 'hod') AND [EngineeringSection] IS NOT NULL))");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalRequest_DecidedById",
                schema: "eq",
                table: "ApprovalRequest",
                column: "DecidedById");

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalRequest_RequestedById_RequestedUtc",
                schema: "eq",
                table: "ApprovalRequest",
                columns: new[] { "RequestedById", "RequestedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalRequest_State_Section_RequestedUtc",
                schema: "eq",
                table: "ApprovalRequest",
                columns: new[] { "State", "Section", "RequestedUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalRequest_TargetKey_State",
                schema: "eq",
                table: "ApprovalRequest",
                columns: new[] { "TargetKey", "State" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Repair-U2ab F5 (D-518): never drop saved approvals or engineering hierarchy assignments.
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM [eq].[ApprovalRequest])
                    OR EXISTS (SELECT 1 FROM [eq].[UserProfile] WHERE [EngineeringLevel] <> 'user' OR [EngineeringSection] IS NOT NULL OR [HierarchyVersion] <> 0)
                    THROW 50001, 'Cannot roll back saved approval requests or engineering hierarchy assignments. Restore the pre-migration backup instead.', 1;
                """);
            migrationBuilder.DropTable(
                name: "ApprovalRequest",
                schema: "eq");

            migrationBuilder.DropIndex(
                name: "UX_UserProfile_ActiveEngineeringHod",
                schema: "eq",
                table: "UserProfile");

            migrationBuilder.DropIndex(
                name: "UX_UserProfile_ActiveEngineeringSectionHead",
                schema: "eq",
                table: "UserProfile");

            migrationBuilder.DropCheckConstraint(
                name: "CK_UserProfile_EngineeringHierarchy",
                schema: "eq",
                table: "UserProfile");

            migrationBuilder.DropColumn(
                name: "EngineeringLevel",
                schema: "eq",
                table: "UserProfile");

            migrationBuilder.DropColumn(
                name: "EngineeringSection",
                schema: "eq",
                table: "UserProfile");

            migrationBuilder.DropColumn(
                name: "HierarchyVersion",
                schema: "eq",
                table: "UserProfile");
        }
    }
}
