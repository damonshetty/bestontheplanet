using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BestOnThePlanet.Forecast.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddBookmakerOdds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "locked_odds",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    MatchId = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Bookmaker = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Source = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    CapturedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LockedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Method = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    PricesJson = table.Column<string>(type: "jsonb", nullable: false),
                    ImpliedJson = table.Column<string>(type: "jsonb", nullable: false),
                    Overround = table.Column<double>(type: "double precision", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_locked_odds", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "market_scores",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OddsId = table.Column<Guid>(type: "uuid", nullable: false),
                    MatchId = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Bookmaker = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ProbabilitiesJson = table.Column<string>(type: "jsonb", nullable: false),
                    Actual = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Brier = table.Column<double>(type: "double precision", nullable: false),
                    LogLoss = table.Column<double>(type: "double precision", nullable: false),
                    Correct = table.Column<bool>(type: "boolean", nullable: false),
                    ScoredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_market_scores", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_locked_odds_MatchId_Bookmaker",
                schema: "forecast_svc",
                table: "locked_odds",
                columns: new[] { "MatchId", "Bookmaker" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_market_scores_OddsId",
                schema: "forecast_svc",
                table: "market_scores",
                column: "OddsId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "locked_odds",
                schema: "forecast_svc");

            migrationBuilder.DropTable(
                name: "market_scores",
                schema: "forecast_svc");
        }
    }
}
