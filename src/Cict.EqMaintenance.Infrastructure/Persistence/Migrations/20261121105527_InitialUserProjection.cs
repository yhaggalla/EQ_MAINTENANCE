using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialUserProjection : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "eq");

            migrationBuilder.CreateTable(
                name: "UserProfile",
                schema: "eq",
                columns: table => new
                {
                    ProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PortalSubjectId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    NormalizedUserName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    DisplayName = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    Email = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    PortalProjectionRevision = table.Column<long>(type: "bigint", nullable: false),
                    PortalStateHash = table.Column<string>(type: "char(64)", unicode: false, fixedLength: true, maxLength: 64, nullable: false),
                    CreatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserProfile", x => x.ProfileId);
                    table.CheckConstraint("CK_UserProfile_StateHash", "LEN([PortalStateHash]) = 64");
                });

            migrationBuilder.CreateTable(
                name: "UserProfileRole",
                schema: "eq",
                columns: table => new
                {
                    ProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RoleCode = table.Column<string>(type: "varchar(64)", unicode: false, maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UserProfileRole", x => new { x.ProfileId, x.RoleCode });
                    table.CheckConstraint("CK_UserProfileRole_Code", "[RoleCode] IN ('eq-maintenance:admin', 'eq-maintenance:management', 'eq-maintenance:eq-team', 'eq-maintenance:fac-team')");
                    table.ForeignKey(
                        name: "FK_UserProfileRole_UserProfile_ProfileId",
                        column: x => x.ProfileId,
                        principalSchema: "eq",
                        principalTable: "UserProfile",
                        principalColumn: "ProfileId",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_UserProfile_NormalizedUserName",
                schema: "eq",
                table: "UserProfile",
                column: "NormalizedUserName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserProfile_PortalSubjectId",
                schema: "eq",
                table: "UserProfile",
                column: "PortalSubjectId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UserProfileRole",
                schema: "eq");

            migrationBuilder.DropTable(
                name: "UserProfile",
                schema: "eq");
        }
    }
}
