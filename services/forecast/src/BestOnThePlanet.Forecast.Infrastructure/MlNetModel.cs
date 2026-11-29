using System.Collections.Concurrent;
using System.Text.Json;
using BestOnThePlanet.Forecast.Core;
using Microsoft.ML;
using Microsoft.ML.Data;

namespace BestOnThePlanet.Forecast.Infrastructure;

public sealed class FeatureRow
{
    public float RatingDiff { get; set; }

    public float RdA { get; set; }

    public float RdB { get; set; }

    public float FormA { get; set; }

    public float FormB { get; set; }

    public float FormDiff { get; set; }

    public float HomeA { get; set; }

    public float WhiteA { get; set; }

    public float Expected { get; set; }

    public string Outcome { get; set; } = "";

    public static FeatureRow From(MatchFeatures features, MatchOutcome? outcome = null)
    {
        var expected = Glicko2.ExpectedScore(features.SideA.Rating, features.SideA.Rd, features.SideB.Rating, features.SideB.Rd);
        return new FeatureRow
        {
            RatingDiff = (float)((features.SideA.Rating - features.SideB.Rating) / 400.0),
            RdA = (float)(features.SideA.Rd / 350.0),
            RdB = (float)(features.SideB.Rd / 350.0),
            FormA = (float)features.SideA.Form,
            FormB = (float)features.SideB.Form,
            FormDiff = (float)(features.SideA.Form - features.SideB.Form),
            HomeA = features.Home switch
            {
                HomeAdvantage.SideA => 1f,
                HomeAdvantage.SideB => -1f,
                _ => 0f,
            },
            WhiteA = features.Colour switch
            {
                PieceColour.SideAWhite => 1f,
                PieceColour.SideBWhite => -1f,
                _ => 0f,
            },
            Expected = (float)expected,
            Outcome = outcome switch
            {
                MatchOutcome.SideA => "side_a",
                MatchOutcome.Draw => "draw",
                MatchOutcome.SideB => "side_b",
                _ => "",
            },
        };
    }
}

public sealed class ScoreRow
{
    [ColumnName("PredictedLabel")]
    public string PredictedLabel { get; set; } = "";

    [ColumnName("Score")]
    public float[] Score { get; set; } = [];
}

public sealed class MlNetTrainer : IModelTrainer
{
    public const string ModelName = "mlnet-sdca";

    public ITrainedModel Train(Sport sport, IReadOnlyList<HistoricalMatch> training)
    {
        var rows = training.Where(match => match.Sport == sport).ToList();
        var labels = rows.Select(match => FeatureRow.From(match.Features, match.Outcome).Outcome).Distinct(StringComparer.Ordinal).ToList();
        var required = sport == Sport.Chess ? 3 : 2;
        if (rows.Count < 12 || labels.Count < required)
        {
            throw new InsufficientTrainingDataException(
                $"{sport.ToString().ToLowerInvariant()} training window has {rows.Count} rows and {labels.Count} outcomes; ML.NET was not fit.");
        }

        var ml = new MLContext(seed: 42);
        var data = ml.Data.LoadFromEnumerable(rows.Select(match => FeatureRow.From(match.Features, match.Outcome)));
        var pipeline = ml.Transforms.Conversion.MapValueToKey("Label", nameof(FeatureRow.Outcome))
            .Append(ml.Transforms.Concatenate(
                "Features",
                nameof(FeatureRow.RatingDiff),
                nameof(FeatureRow.RdA),
                nameof(FeatureRow.RdB),
                nameof(FeatureRow.FormA),
                nameof(FeatureRow.FormB),
                nameof(FeatureRow.FormDiff),
                nameof(FeatureRow.HomeA),
                nameof(FeatureRow.WhiteA),
                nameof(FeatureRow.Expected)))
            .Append(ml.MulticlassClassification.Trainers.SdcaMaximumEntropy("Label", "Features"))
            .Append(ml.Transforms.Conversion.MapKeyToValue("PredictedLabel"));
        var model = pipeline.Fit(data);
        var slots = ReadSlots(model, data.Schema);
        return new MlNetTrainedModel(ml, model, data.Schema, sport, slots);
    }

    public static MlNetTrainedModel Load(string path, Sport sport)
    {
        MLContext ml = null!;
        ITransformer model = null!;
        DataViewSchema schema = null!;
        string[] slots = [];
        ModelFileLock.WithExclusive(path, () =>
        {
            ml = new MLContext(seed: 42);
            var loaded = ml.Model.Load(path, out var loadedSchema);
            model = loaded;
            schema = loadedSchema;
            var sidecar = path + ".labels.json";
            slots = File.Exists(sidecar)
                ? JsonSerializer.Deserialize<string[]>(File.ReadAllText(sidecar)) ?? []
                : ReadSlots(loaded, loadedSchema);
        });

        return new MlNetTrainedModel(ml, model, schema, sport, slots);
    }

    internal static string[] ReadSlots(ITransformer model, DataViewSchema schema)
    {
        var output = model.GetOutputSchema(schema);
        var column = output.GetColumnOrNull("Score");
        if (column is null)
        {
            return [];
        }

        VBuffer<ReadOnlyMemory<char>> names = default;
        column.Value.GetSlotNames(ref names);
        return names.DenseValues().Select(value => value.ToString()).ToArray();
    }
}

public sealed class MlNetTrainedModel : ITrainedModel
{
    private readonly MLContext _ml;
    private readonly ITransformer _model;
    private readonly DataViewSchema _schema;
    private readonly Sport _sport;
    private readonly string[] _slots;
    private readonly PredictionEngine<FeatureRow, ScoreRow> _engine;
    private readonly object _gate = new();

    public MlNetTrainedModel(MLContext ml, ITransformer model, DataViewSchema schema, Sport sport, string[] slots)
    {
        _ml = ml;
        _model = model;
        _schema = schema;
        _sport = sport;
        _slots = slots;
        _engine = ml.Model.CreatePredictionEngine<FeatureRow, ScoreRow>(model);
    }

    public string Name => MlNetTrainer.ModelName;

    public OutcomeDistribution Predict(MatchFeatures features)
    {
        ScoreRow predicted;
        lock (_gate)
        {
            predicted = _engine.Predict(FeatureRow.From(features));
        }

        var map = new Dictionary<string, double>(StringComparer.Ordinal);
        var scores = predicted.Score ?? [];
        if (_slots.Length == scores.Length && _slots.Length > 0)
        {
            for (var index = 0; index < _slots.Length; index += 1)
            {
                map[_slots[index]] = scores[index];
            }
        }
        else
        {
            var labels = OutcomeDistribution.Labels(_sport);
            for (var index = 0; index < scores.Length && index < labels.Count; index += 1)
            {
                map[labels[index]] = scores[index];
            }
        }

        return OutcomeDistribution.FromLabelMap(_sport, map);
    }

    public void Save(string path)
    {
        var labels = JsonSerializer.Serialize(_slots);
        ModelFileLock.Replace(path, temp =>
        {
            _ml.Model.Save(_model, _schema, temp);
            File.WriteAllText(temp + ".labels.json", labels);
        }, alsoLabels: true);
    }
}

/// <summary>
/// One writer at a time for a model zip. Threads in this process share a monitor.
/// Other processes, including the API and the worker on the same volume, take an exclusive lock on a sibling file.
/// The zip is written to a temporary name and moved into place, so a reader never sees a half-written model.
/// </summary>
public static class ModelFileLock
{
    private static readonly ConcurrentDictionary<string, object> Gates = new(StringComparer.Ordinal);

    public static void Replace(string path, Action<string> writeTemp, bool alsoLabels = false)
    {
        WithExclusive(path, () =>
        {
            var labelsPath = path + ".labels.json";
            if (File.Exists(path) && new FileInfo(path).Length > 0 && (!alsoLabels || (File.Exists(labelsPath) && new FileInfo(labelsPath).Length > 0)))
            {
                return;
            }

            var temp = path + ".partial-" + Guid.NewGuid().ToString("n");
            writeTemp(temp);
            File.Move(temp, path, overwrite: true);
            if (alsoLabels && File.Exists(temp + ".labels.json"))
            {
                File.Move(temp + ".labels.json", labelsPath, overwrite: true);
            }
        });
    }

    public static void WithExclusive(string path, Action action)
    {
        var full = Path.GetFullPath(path);
        var gate = Gates.GetOrAdd(full, _ => new object());
        lock (gate)
        {
            var directory = Path.GetDirectoryName(full);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }

            using var stream = new FileStream(full + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            action();
        }
    }
}

public sealed class RoutingPredictor : IPredictor
{
    private readonly object _gate = new();
    private readonly Dictionary<string, MlNetTrainedModel> _loaded = new(StringComparer.Ordinal);

    public OutcomeDistribution Predict(ModelVersion version, MatchFeatures features)
    {
        if (version.Kind == ModelKind.Baseline)
        {
            return BaselinePredictor.Predict(features);
        }

        if (string.IsNullOrWhiteSpace(version.ArtifactPath) || !File.Exists(version.ArtifactPath))
        {
            throw new ForecastRejectedException(
                ForecastRejection.Invalid,
                $"The ML.NET artifact for {version.Name} {version.Version} is not on disk.");
        }

        return Load(version.ArtifactPath, version.Sport).Predict(features);
    }

    private MlNetTrainedModel Load(string path, Sport sport)
    {
        lock (_gate)
        {
            if (_loaded.TryGetValue(path, out var cached))
            {
                return cached;
            }

            var model = MlNetTrainer.Load(path, sport);
            _loaded[path] = model;
            return model;
        }
    }
}
