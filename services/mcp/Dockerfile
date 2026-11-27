FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/BestOnThePlanet.Mcp.Server/BestOnThePlanet.Mcp.Server.csproj -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:8.0
WORKDIR /app
COPY --from=build /app .
ENV RAG_PROVIDER=mock \
    AZURE_OPENAI_ENABLED=false \
    MCP_HTTP_BIND=0.0.0.0 \
    MCP_HTTP_PORT=5090
EXPOSE 5090
ENTRYPOINT ["dotnet", "BestOnThePlanet.Mcp.Server.dll", "--http"]
