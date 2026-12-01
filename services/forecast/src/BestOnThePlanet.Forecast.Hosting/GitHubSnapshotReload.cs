using System.Net.Http.Headers;
using System.Text.RegularExpressions;
using BestOnThePlanet.Forecast.Core;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace BestOnThePlanet.Forecast.Hosting;

/// <summary>
/// When FORECAST_SNAPSHOT_RELOAD is exactly "github", replace the baked snapshot
/// with the file committed on main. A bad file, or a failed read, leaves the
/// snapshot already in memory. The token is not written to the log.
/// </summary>
public sealed class GitHubSnapshotReloadService : BackgroundService
{
    public const string AllowedPath = "services/forecast/snapshot/public.json";

    private static readonly Regex RepoPattern = new("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", RegexOptions.CultureInvariant | RegexOptions.Compiled);

    private readonly PublicSnapshotSource _source;
    private readonly IConfiguration _configuration;
    private readonly ILogger<GitHubSnapshotReloadService> _logger;
    private readonly HttpClient _http;

    public GitHubSnapshotReloadService(PublicSnapshotSource source, IConfiguration configuration, ILogger<GitHubSnapshotReloadService> logger)
    {
        _source = source;
        _configuration = configuration;
        _logger = logger;
        _http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var token = _configuration["FORECAST_GITHUB_TOKEN"];
        var repo = string.IsNullOrWhiteSpace(_configuration["FORECAST_GITHUB_REPO"])
            ? "damonshetty/bestontheplanet"
            : _configuration["FORECAST_GITHUB_REPO"]!;
        var path = string.IsNullOrWhiteSpace(_configuration["FORECAST_SNAPSHOT_GITHUB_PATH"])
            ? AllowedPath
            : _configuration["FORECAST_SNAPSHOT_GITHUB_PATH"]!;
        if (string.IsNullOrWhiteSpace(token) || !RepoPattern.IsMatch(repo) || path != AllowedPath)
        {
            _logger.LogWarning("Snapshot reload is on but the GitHub read settings are incomplete. Serving the baked snapshot.");
            return;
        }

        var interval = Interval(_configuration["FORECAST_SNAPSHOT_RELOAD_MINUTES"]);
        while (!stoppingToken.IsCancellationRequested)
        {
            await ReloadAsync(repo, path, token, stoppingToken);
            try
            {
                await Task.Delay(interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    public override void Dispose()
    {
        _http.Dispose();
        base.Dispose();
    }

    private async Task ReloadAsync(string repo, string path, string token, CancellationToken cancellationToken)
    {
        try
        {
            using var request = new HttpRequestMessage(
                HttpMethod.Get,
                $"https://api.github.com/repos/{repo}/contents/{path}?ref=main");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github.raw"));
            request.Headers.UserAgent.ParseAdd("bestontheplanet-forecast");
            request.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
            using var response = await _http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("Snapshot reload kept the baked file. GitHub returned {Status}.", (int)response.StatusCode);
                return;
            }

            var json = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!PublicSnapshotFile.TryParse(json, out var snapshot, out var error))
            {
                _logger.LogWarning("Snapshot reload kept the baked file. {Reason}", error);
                return;
            }

            _source.Replace(snapshot);
            _logger.LogInformation("Snapshot reload applied {Upcoming} forecasts.", snapshot.Upcoming.Count);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            // Shutting down.
        }
        catch (Exception exception)
        {
            _logger.LogWarning("Snapshot reload kept the baked file. {Reason}", exception.Message);
        }
    }

    private static TimeSpan Interval(string? minutesText)
    {
        var minutes = 60;
        if (int.TryParse(minutesText, out var parsed))
        {
            minutes = Math.Clamp(parsed, 15, 24 * 60);
        }

        return TimeSpan.FromMinutes(minutes);
    }
}
