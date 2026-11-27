using BestOnThePlanet.Forecast.Core;

namespace BestOnThePlanet.Forecast.Hosting;

public static class PublicForecastApi
{
    public static void MapPublicForecastApi(this WebApplication app)
    {
        app.MapGet("/health/live", () => Results.Ok(new { status = "live", service = "forecast", mode = "snapshot" }));
        app.MapGet("/health/ready", (PublicSnapshot snapshot) =>
            Results.Ok(new { status = "ready", mode = "snapshot", upcoming = snapshot.Upcoming.Count, scored = snapshot.TrackRecord.Count }));

        app.MapGet("/forecasts/upcoming", (PublicSnapshot snapshot, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Upcoming(snapshot, parsed));
        });

        app.MapGet("/forecasts/{key}", (string key, PublicSnapshot snapshot) =>
        {
            if (key.Length > 80)
            {
                return Results.BadRequest(new { error = "That forecast key is not valid." });
            }

            var row = PublicProjection.Find(snapshot, key);
            return row is null
                ? Results.NotFound(new
                {
                    error = "No forecast is stored for that id.",
                    disclaimer = PublicCopy.Disclaimer,
                    disclaimerUrl = PublicCopy.DisclaimerUrl,
                })
                : ShowcaseResponses.PublicJson(PublicProjection.Forecast(row));
        });

        app.MapGet("/track-record", (PublicSnapshot snapshot, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Track(snapshot, parsed));
        });

        app.MapGet("/calibration", (PublicSnapshot snapshot, string? sport) =>
        {
            if (!SportOrEmpty(sport, out var parsed))
            {
                return Results.BadRequest(new { error = "sport must be chess or cricket." });
            }

            return ShowcaseResponses.PublicJson(PublicProjection.Calibration(snapshot, parsed));
        });

        app.MapGet("/model-card", (PublicSnapshot snapshot) => ShowcaseResponses.PublicJson(PublicProjection.ModelCard(snapshot)));
        app.MapGet("/models", (PublicSnapshot snapshot) => ShowcaseResponses.PublicJson(PublicProjection.ModelCard(snapshot)));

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
