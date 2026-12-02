using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Cict.EqMaintenance.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SparePartRightCardVisibility : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // U2-C50 (D-472): explicit right-card visibility choices, one row per part with a choice. Idempotent: a database that already
            // has the table (or part of its indexes) is completed, never recreated. Backfill: existing parts get no row, which the read rule
            // (SparePartRegister.ShownInRightCard) evaluates to the decided default: "Not recorded" hidden, every other part shown. Storing
            // no row keeps the default live, so a later first condition or an Overdue / Due soon flag still shows the part.
            migrationBuilder.Sql("""
                IF OBJECT_ID(N'eq.SparePartVisibility', N'U') IS NULL
                CREATE TABLE [eq].[SparePartVisibility] (
                    [PartPositionId] uniqueidentifier NOT NULL,
                    [EquipmentId] uniqueidentifier NOT NULL,
                    [Shown] bit NOT NULL,
                    [HiddenWhileNotRecorded] bit NOT NULL,
                    [HiddenWhileFlagged] bit NOT NULL,
                    [HiddenDueOn] date NULL,
                    [ChangedUtc] datetime2(3) NOT NULL,
                    [ChangedByProfileId] uniqueidentifier NULL,
                    CONSTRAINT [PK_SparePartVisibility] PRIMARY KEY ([PartPositionId]),
                    CONSTRAINT [FK_SparePartVisibility_PartPosition_Equipment] FOREIGN KEY ([PartPositionId], [EquipmentId])
                        REFERENCES [eq].[PartPosition] ([Id], [EquipmentId]),
                    CONSTRAINT [FK_SparePartVisibility_UserProfile_ChangedByProfileId] FOREIGN KEY ([ChangedByProfileId])
                        REFERENCES [eq].[UserProfile] ([ProfileId])
                );
                IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_SparePartVisibility_ChangedByProfileId' AND [object_id] = OBJECT_ID(N'eq.SparePartVisibility'))
                    CREATE INDEX [IX_SparePartVisibility_ChangedByProfileId] ON [eq].[SparePartVisibility] ([ChangedByProfileId]);
                IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_SparePartVisibility_PartPositionId_EquipmentId' AND [object_id] = OBJECT_ID(N'eq.SparePartVisibility'))
                    CREATE INDEX [IX_SparePartVisibility_PartPositionId_EquipmentId] ON [eq].[SparePartVisibility] ([PartPositionId], [EquipmentId]);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF OBJECT_ID(N'eq.SparePartVisibility', N'U') IS NOT NULL AND EXISTS (SELECT 1 FROM [eq].[SparePartVisibility])
                    THROW 50001, 'Cannot roll back the right-card visibility choices. Restore the pre-migration backup instead.', 1;
                """);
            migrationBuilder.DropTable(
                name: "SparePartVisibility",
                schema: "eq");
        }
    }
}
