using BestOnThePlanet.Forecast.Core;
using Npgsql;

namespace BestOnThePlanet.Forecast.Infrastructure;

/// <summary>
/// Reads the latest ranking snapshot from the existing Payload database.
/// The connection is forced read-only. This service never writes to that database.
/// Form is not stored on the snapshot, so a looked-up side gets form 0.5 unless the JSON export supplied it.
/// </summary>
public static class PayloadRatings
{
    public const string Sql = """
        SELECT c.slug AS sport,
               COALESCE(item->>'slug', item->>'personCode', item->>'personId') AS side_id,
               (item->>'elo')::double precision AS rating,
               COALESCE((item->>'ratingDeviation')::double precision, 350) AS rd
        FROM public.ranking_snapshots AS snapshot
        JOIN public.categories AS c ON c.id = snapshot.category_id
        CROSS JOIN LATERAL jsonb_array_elements(snapshot.ranked) AS item
        WHERE c.slug = ANY(@sports)
          AND snapshot.as_of = (
              SELECT MAX(later.as_of)
              FROM public.ranking_snapshots AS later
              WHERE later.category_id = snapshot.category_id
          )
        """;

    public static string WithReadOnly(string connectionString)
    {
        if (connectionString.Contains("default_transaction_read_only", StringComparison.OrdinalIgnoreCase))
        {
            return connectionString;
        }

        var separator = connectionString.TrimEnd().EndsWith(';') ? "" : ";";
        return connectionString + separator + "Options=-c default_transaction_read_only=on";
    }

    public static void EnsureSelectOnly(string sql)
    {
        var stripped = sql.Trim();
        if (!stripped.StartsWith("SELECT", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("The ratings reader only runs a SELECT.");
        }

        foreach (var word in new[] { "INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE", "CREATE", "GRANT" })
        {
            if (ContainsWord(stripped, word))
            {
                throw new InvalidOperationException($"The ratings reader refuses SQL that contains {word}.");
            }
        }
    }

    private static bool ContainsWord(string sql, string word)
    {
        var index = 0;
        while ((index = sql.IndexOf(word, index, StringComparison.OrdinalIgnoreCase)) >= 0)
        {
            var before = index == 0 || !char.IsLetterOrDigit(sql[index - 1]);
            var after = index + word.Length >= sql.Length || !char.IsLetterOrDigit(sql[index + word.Length]);
            if (before && after)
            {
                return true;
            }

            index += word.Length;
        }

        return false;
    }
}

public sealed class PayloadRatingSource(string connectionString) : IRatingSource
{
    public async Task<SideState?> FindAsync(Sport sport, string sideId, CancellationToken cancellationToken)
    {
        PayloadRatings.EnsureSelectOnly(PayloadRatings.Sql);
        var sportName = sport.ToString().ToLowerInvariant();
        await using var connection = new NpgsqlConnection(PayloadRatings.WithReadOnly(connectionString));
        await connection.OpenAsync(cancellationToken);
        await using var command = new NpgsqlCommand(PayloadRatings.Sql, connection);
        command.Parameters.AddWithValue("sports", new[] { sportName });
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
        {
            var id = reader.GetString(1);
            if (!id.Equals(sideId, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var rating = reader.IsDBNull(2) ? 1500 : reader.GetDouble(2);
            var rd = reader.IsDBNull(3) ? 350 : reader.GetDouble(3);
            return new SideState(id, rating, rd, 0.06, 0.5);
        }

        return null;
    }
}
