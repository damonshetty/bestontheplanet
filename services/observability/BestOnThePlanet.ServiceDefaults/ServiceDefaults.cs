using Azure.Monitor.OpenTelemetry.AspNetCore;
using BestOnThePlanet.Telemetry;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Diagnostics;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace BestOnThePlanet.ServiceDefaults;

public static class ServiceDefaults
{
    public const string Namespace = "bestontheplanet";

    public static TBuilder AddBotpTelemetry<TBuilder>(this TBuilder builder, string serviceName)
        where TBuilder : IHostApplicationBuilder
    {
        var azure = OtlpGate.AzureMonitorConnectionString();
        if (azure is not null)
        {
            // Azure export skips the local-only host check below. Leave BOTP_OTEL_EXPORTER unset to stay local.
            builder.Services.AddOpenTelemetry().UseAzureMonitor(options => options.ConnectionString = azure);
            return builder;
        }
        if (!OtlpGate.ExportEnabled()) return builder;

        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("OTEL_EXPORTER_OTLP_PROTOCOL")))
            Environment.SetEnvironmentVariable("OTEL_EXPORTER_OTLP_PROTOCOL", "http/protobuf");

        builder.Services.AddOpenTelemetry()
            .ConfigureResource(resource => resource.AddService(
                serviceName: serviceName,
                serviceNamespace: Namespace,
                autoGenerateServiceInstanceId: false))
            .WithTracing(tracing => tracing
                .AddSource(AskSteps.SourceName)
                .AddSource(ForecastTrace.SourceName)
                .AddAspNetCoreInstrumentation()
                .AddHttpClientInstrumentation()
                .AddProcessor(new DropUserAgentProcessor())
                .SetSampler(new AlwaysOnSampler())
                .AddOtlpExporter())
            .WithMetrics(metrics => metrics
                .AddMeter(AskSteps.MeterName)
                .AddRuntimeInstrumentation()
                .AddOtlpExporter());
        return builder;
    }
}

file sealed class DropUserAgentProcessor : BaseProcessor<Activity>
{
    public override void OnEnd(Activity data) => data.SetTag("user_agent.original", null);
}
