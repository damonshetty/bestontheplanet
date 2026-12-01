using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Hosting;

public static class PublicForecastApi
{
    public static void MapPublicForecastApi(this WebApplication app)
    {
        app.MapGet("/health/live", () => Results.Ok(new { status = "live", service = "forecast", mode = "snapshot" }));
        app.MapGet("/health/ready", (PublicSnapshotSource source) =>
            Results.Ok(new { status = "ready", mode = "snapshot", upcoming = source.Current.Upcoming.Count, scored = source.Current.TrackRecord.Count }));

        app.MapGet("/forecasts/upcoming", (PublicSnapshotSource source, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Upcoming(source.Current, parsed));
        });

        app.MapGet("/forecasts/{key}", (string key, PublicSnapshotSource source) =>
        {
            if (key.Length > 80)
            {
                return Results.BadRequest(new { error = "That forecast key is not valid." });
            }

            var row = PublicProjection.Find(source.Current, key);
            return row is null
                ? Results.NotFound(new
                {
                    error = "No forecast is stored for that id.",
                    disclaimer = PublicCopy.Disclaimer,
                    disclaimerUrl = PublicCopy.DisclaimerUrl,
                })
                : ShowcaseResponses.PublicJson(PublicProjection.Forecast(row));
        });

        app.MapGet("/track-record", (PublicSnapshotSource source, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Track(source.Current, parsed));
        });

        app.MapGet("/calibration", (PublicSnapshotSource source, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Calibration(source.Current, parsed));
        });

        app.MapGet("/model-card", (PublicSnapshotSource source) => ShowcaseResponses.PublicJson(PublicProjection.ModelCard(source.Current)));
        app.MapGet("/models", (PublicSnapshotSource source) => ShowcaseResponses.PublicJson(PublicProjection.ModelCard(source.Current)));

        app.MapPost("/forecasts", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapMethods("/forecasts/{key}", ["PUT", "PATCH", "DELETE"], () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/odds", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/odds/import", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapGet("/odds", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/results", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/results/ingest", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/models/promotions", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapGet("/evaluation", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/admin", () => ShowcaseResponses.ReadOnlyClosed());
        app.MapPost("/admin/{*rest}", () => ShowcaseResponses.ReadOnlyClosed());
    }

    private static bool SportOrEmpty(string? sport, out string? parsed)
    {
        parsed = null;
        if (string.IsNullOrWhiteSpace(sport))
        {
            return true;
        }

        if (sport.Equals("chess", StringComparison.OrdinalIgnoreCase) || sport.Equals("cricket", StringComparison.OrdinalIgnoreCase))
        {
            parsed = sport.ToLowerInvariant();
            return true;
        }

        return false;
    }
}
