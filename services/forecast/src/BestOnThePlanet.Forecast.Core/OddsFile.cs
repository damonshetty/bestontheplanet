using System.Globalization;
using System.Text.Json;

namespace BestOnThePlanet.Forecast.Core;

public static class OddsFile
{
    public static IReadOnlyList<MarketQuote> Parse(string json)
    {
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind == JsonValueKind.Array)
        {
            return root.EnumerateArray().Select(row => ReadQuote(row)).ToList();
        }

        if (!root.TryGetProperty("rows", out var rows))
        {
            throw new ForecastRejectedException(ForecastRejection.Invalid, "An odds file needs a rows array.");
        }

        var fallbackSource = root.TryGetProperty("source", out var source) ? source.GetString() : null;
        var fallbackBook = root.TryGetProperty("bookmaker", out var bookmaker) ? bookmaker.GetString() : null;
        return rows.EnumerateArray().Select(row => ReadQuote(row, fallbackBook, fallbackSource)).ToList();
    }

    public static IReadOnlyList<MarketQuote> ParseCsv(string csv)
    {
        var lines = csv.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (lines.Length <= 1)
        {
            return [];
        }

        var grouped = new Dictionary<string, List<string[]>>(StringComparer.Ordinal);
        foreach (var line in lines.Skip(1))
        {
            var cells = line.Split(',');
            if (cells.Length < 9)
            {
                throw new ForecastRejectedException(ForecastRejection.Invalid, "An odds CSV row needs 9 columns.");
            }

            var key = string.Join('|', cells[0], cells[2]);
            if (!grouped.TryGetValue(key, out var rows))
            {
                rows = [];
                grouped[key] = rows;
            }

            rows.Add(cells);
        }

        return grouped.Values.Select(rows =>
        {
            var first = rows[0];
            return new MarketQuote(
                first[0],
                SportOf(first[1]),
                first[2],
                first[3],
                DateTimeOffset.Parse(first[4], CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind),
                DateTimeOffset.Parse(first[5], CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind),
                MethodOf(first[6]),
                rows.Select(row => new QuotedPrice(row[7], double.Parse(row[8], CultureInfo.InvariantCulture))).ToList());
        }).ToList();
    }

    public static string WriteCsv(IEnumerable<MarketQuote> quotes)
    {
        var builder = new System.Text.StringBuilder();
        builder.AppendLine("matchId,sport,bookmaker,source,capturedAt,startsAt,method,outcome,decimalOdds");
        foreach (var quote in quotes)
        {
            foreach (var price in quote.Prices)
            {
                builder.AppendLine(string.Join(',',
                    quote.MatchId,
                    quote.Sport.ToString().ToLowerInvariant(),
                    quote.Bookmaker,
                    quote.Source,
                    quote.CapturedAt.ToString("O"),
                    quote.StartsAt.ToString("O"),
                    quote.Method.ToString().ToLowerInvariant(),
                    price.OutcomeId,
                    price.DecimalOdds.ToString("0.####", CultureInfo.InvariantCulture)));
            }
        }

        return builder.ToString();
    }

    public static object ToDto(MarketQuote quote) => new
    {
        matchId = quote.MatchId,
        sport = quote.Sport.ToString().ToLowerInvariant(),
        bookmaker = quote.Bookmaker,
        source = quote.Source,
        capturedAt = quote.CapturedAt,
        startsAt = quote.StartsAt,
        method = quote.Method.ToString().ToLowerInvariant(),
        outcomes = quote.Prices.Select(price => new { id = price.OutcomeId, decimalOdds = price.DecimalOdds }),
    };

    private static MarketQuote ReadQuote(JsonElement row, string? fallbackBook = null, string? fallbackSource = null)
    {
        var sport = SportOf(row.GetProperty("sport").GetString());
        var outcomes = row.GetProperty("outcomes").EnumerateArray().Select(outcome => new QuotedPrice(
            outcome.GetProperty("id").GetString() ?? "",
            outcome.GetProperty("decimalOdds").GetDouble())).ToList();
        return new MarketQuote(
            row.GetProperty("matchId").GetString() ?? "",
            sport,
            row.TryGetProperty("bookmaker", out var bookmaker) ? bookmaker.GetString() ?? fallbackBook ?? "" : fallbackBook ?? "",
            row.TryGetProperty("source", out var source) ? source.GetString() ?? fallbackSource ?? "" : fallbackSource ?? "",
            row.GetProperty("capturedAt").GetDateTimeOffset(),
            row.GetProperty("startsAt").GetDateTimeOffset(),
            row.TryGetProperty("method", out var method) ? MethodOf(method.GetString()) : OddsRemoval.Proportional,
            outcomes);
    }

    private static Sport SportOf(string? value) =>
        string.Equals(value, "cricket", StringComparison.OrdinalIgnoreCase) ? Sport.Cricket : Sport.Chess;

    private static OddsRemoval MethodOf(string? value) =>
        string.Equals(value, "shin", StringComparison.OrdinalIgnoreCase) ? OddsRemoval.Shin : OddsRemoval.Proportional;
}
