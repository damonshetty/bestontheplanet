var builder = DistributedApplication.CreateBuilder(args);

var forecast = builder.AddProject<Projects.BestOnThePlanet_Forecast_Public>("forecast")
    .WithHttpEndpoint(port: 5080, name: "http")
    .WithEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:18890")
    .WithEnvironment("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf");

builder.AddProject<Projects.BestOnThePlanet_Mcp_Server>("mcp")
    .WithArgs("--http")
    .WithEnvironment("MCP_HTTP_BIND", "127.0.0.1")
    .WithEnvironment("FORECAST_API_URL", forecast.GetEndpoint("http"))
    .WithEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:18890")
    .WithEnvironment("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf");

builder.Build().Run();
