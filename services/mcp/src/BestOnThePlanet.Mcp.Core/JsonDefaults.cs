namespace BestOnThePlanet.Mcp.Core;

public static class JsonDefaults
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.Never,
        WriteIndented = false,
    };

    public static string Serialize(object value) =>
        JsonSerializer.Serialize(value, value.GetType(), Options);

    public static JsonElement SerializeToElement(object value) =>
        JsonSerializer.SerializeToElement(value, value.GetType(), Options);
}
