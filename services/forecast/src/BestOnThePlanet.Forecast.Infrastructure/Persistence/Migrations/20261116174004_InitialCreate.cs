using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace BestOnThePlanet.Forecast.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.EnsureSchema(
                name: "forecast_svc");

            migrationBuilder.CreateTable(
                name: "inbox",
                schema: "forecast_svc",
                columns: table => new
                {
                    MessageId = table.Column<string>(type: "character varying(180)", maxLength: 180, nullable: false),
                    ProcessedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_inbox", x => x.MessageId);
                });

            migrationBuilder.CreateTable(
                name: "model_versions",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Version = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Kind = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Role = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    ArtifactPath = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_model_versions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "promotion_decisions",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ChampionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ChallengerId = table.Column<Guid>(type: "uuid", nullable: false),
                    ChampionName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    ChallengerName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    SampleSize = table.Column<int>(type: "integer", nullable: false),
                    ChampionBrier = table.Column<double>(type: "double precision", nullable: false),
                    ChallengerBrier = table.Column<double>(type: "double precision", nullable: false),
                    ChampionLogLoss = table.Column<double>(type: "double precision", nullable: false),
                    ChallengerLogLoss = table.Column<double>(type: "double precision", nullable: false),
                    BrierMargin = table.Column<double>(type: "double precision", nullable: false),
                    LogLossMargin = table.Column<double>(type: "double precision", nullable: false),
                    MinimumSample = table.Column<int>(type: "integer", nullable: false),
                    Promoted = table.Column<bool>(type: "boolean", nullable: false),
                    Reason = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: false),
                    DecidedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_promotion_decisions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "forecasts",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    MatchId = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LockedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ModelVersionId = table.Column<Guid>(type: "uuid", nullable: false),
                    FeaturesJson = table.Column<string>(type: "jsonb", nullable: false),
                    ProbabilitiesJson = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_forecasts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_forecasts_model_versions_ModelVersionId",
                        column: x => x.ModelVersionId,
                        principalSchema: "forecast_svc",
                        principalTable: "model_versions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "forecast_scores",
                schema: "forecast_svc",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ForecastId = table.Column<Guid>(type: "uuid", nullable: false),
                    MatchId = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    Sport = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ModelVersionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ModelName = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    ProbabilitiesJson = table.Column<string>(type: "jsonb", nullable: false),
                    Actual = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Brier = table.Column<double>(type: "double precision", nullable: false),
                    LogLoss = table.Column<double>(type: "double precision", nullable: false),
                    Correct = table.Column<bool>(type: "boolean", nullable: false),
                    ScoredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_forecast_scores", x => x.Id);
                    table.ForeignKey(
                        name: "FK_forecast_scores_forecasts_ForecastId",
                        column: x => x.ForecastId,
                        principalSchema: "forecast_svc",
                        principalTable: "forecasts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_forecast_scores_ForecastId_ModelVersionId",
                schema: "forecast_svc",
                table: "forecast_scores",
                columns: new[] { "ForecastId", "ModelVersionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_forecasts_MatchId",
                schema: "forecast_svc",
                table: "forecasts",
                column: "MatchId");

            migrationBuilder.CreateIndex(
                name: "IX_forecasts_MatchId_ModelVersionId",
                schema: "forecast_svc",
                table: "forecasts",
                columns: new[] { "MatchId", "ModelVersionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_forecasts_ModelVersionId",
                schema: "forecast_svc",
                table: "forecasts",
                column: "ModelVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_model_versions_Sport_Name_Version",
                schema: "forecast_svc",
                table: "model_versions",
                columns: new[] { "Sport", "Name", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ux_model_versions_one_challenger",
                schema: "forecast_svc",
                table: "model_versions",
                column: "Sport",
                unique: true,
                filter: "\"Role\" = 'challenger'");

            migrationBuilder.CreateIndex(
                name: "ux_model_versions_one_champion",
                schema: "forecast_svc",
                table: "model_versions",
                column: "Sport",
                unique: true,
                filter: "\"Role\" = 'champion'");

            migrationBuilder.CreateIndex(
                name: "IX_promotion_decisions_Sport_DecidedAt",
                schema: "forecast_svc",
                table: "promotion_decisions",
                columns: new[] { "Sport", "DecidedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "forecast_scores",
                schema: "forecast_svc");

            migrationBuilder.DropTable(
                name: "inbox",
                schema: "forecast_svc");

            migrationBuilder.DropTable(
                name: "promotion_decisions",
                schema: "forecast_svc");

            migrationBuilder.DropTable(
                name: "forecasts",
                schema: "forecast_svc");

            migrationBuilder.DropTable(
                name: "model_versions",
                schema: "forecast_svc");
        }
    }
}
