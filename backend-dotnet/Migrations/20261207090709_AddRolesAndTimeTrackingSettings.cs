using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NoBacklog.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddRolesAndTimeTrackingSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "time_tracking_settings",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    max_entries_per_card = table.Column<int>(type: "integer", nullable: false),
                    max_running_timers = table.Column<int>(type: "integer", nullable: false),
                    updated_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_time_tracking_settings", x => x.id);
                    table.CheckConstraint("ck_time_tracking_settings_single_row", "id = 1");
                });

            migrationBuilder.InsertData(
                table: "AspNetRoles",
                columns: new[] { "Id", "ConcurrencyStamp", "Name", "NormalizedName" },
                values: new object[] { "3d6f1c2a-8b4e-4f0a-9c7d-2e5b8a1f6c90", "3d6f1c2a-8b4e-4f0a-9c7d-2e5b8a1f6c90", "Admin", "ADMIN" });

            /*
             * Accounts already exist (roles came after sign-up), so make the first
             * one the admin, as registration now does for a new database. Identity
             * keeps no sign-up date; the account that claimed the pre-account
             * boards owns the lowest board ID, so that is taken as the first.
             * With a single account it is simply that one. With no accounts
             * nothing happens, and the first to register becomes admin.
             */
            migrationBuilder.Sql("""
                INSERT INTO "AspNetUserRoles" ("UserId", "RoleId")
                SELECT u."Id", '3d6f1c2a-8b4e-4f0a-9c7d-2e5b8a1f6c90'
                FROM "AspNetUsers" u
                ORDER BY (SELECT MIN(b.id) FROM boards b WHERE b.owner_id = u."Id") NULLS LAST, u."Id"
                LIMIT 1;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "time_tracking_settings");

            migrationBuilder.DeleteData(
                table: "AspNetRoles",
                keyColumn: "Id",
                keyValue: "3d6f1c2a-8b4e-4f0a-9c7d-2e5b8a1f6c90");
        }
    }
}
