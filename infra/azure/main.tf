resource "azurerm_resource_group" "main" {
  name     = var.resource_group_name
  location = var.location
}

resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-bestontheplanet-demo"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  daily_quota_gb      = var.log_daily_quota_gb
}

resource "azurerm_container_app_environment" "main" {
  name                       = "cae-bestontheplanet-demo"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id
}

resource "azurerm_container_app" "forecast" {
  name                         = "ca-forecast"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azurerm_container_app_environment.main.id
  revision_mode                = "Single"

  secret {
    name  = "ghcr-token"
    value = var.ghcr_token
  }

  secret {
    name  = "forecast-api-token"
    value = var.forecast_api_token
  }

  registry {
    server               = "ghcr.io"
    username             = var.ghcr_username
    password_secret_name = "ghcr-token"
  }

  ingress {
    external_enabled = true
    target_port      = 8080
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }

    dynamic "custom_domain" {
      for_each = var.enable_custom_domains ? [var.forecast_certificate_id] : []
      content {
        name                     = "api.bestontheplanet.org"
        certificate_binding_type = "SniEnabled"
        certificate_id           = custom_domain.value
      }
    }
  }

  template {
    min_replicas = 0
    max_replicas = 1

    container {
      name   = "forecast"
      image  = var.forecast_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "FORECAST_MODE"
        value = "snapshot"
      }

      env {
        name  = "FORECAST_TRUST_INGRESS"
        value = "true"
      }

      env {
        name  = "FORECAST_SNAPSHOT_PATH"
        value = "/app/snapshot/public.json"
      }

      env {
        name        = "FORECAST_API_TOKEN"
        secret_name = "forecast-api-token"
      }

      liveness_probe {
        transport = "HTTP"
        port      = 8080
        path      = "/health/live"
      }

      readiness_probe {
        transport = "HTTP"
        port      = 8080
        path      = "/health/ready"
      }
    }
  }
}

resource "azurerm_container_app" "mcp" {
  name                         = "ca-mcp"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = azurerm_container_app_environment.main.id
  revision_mode                = "Single"

  secret {
    name  = "ghcr-token"
    value = var.ghcr_token
  }

  secret {
    name  = "mcp-api-token"
    value = var.mcp_api_token
  }

  registry {
    server               = "ghcr.io"
    username             = var.ghcr_username
    password_secret_name = "ghcr-token"
  }

  ingress {
    external_enabled = true
    target_port      = 5090
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }

    dynamic "custom_domain" {
      for_each = var.enable_custom_domains ? [var.mcp_certificate_id] : []
      content {
        name                     = "mcp.bestontheplanet.org"
        certificate_binding_type = "SniEnabled"
        certificate_id           = custom_domain.value
      }
    }
  }

  template {
    min_replicas = 0
    max_replicas = 1

    container {
      name   = "mcp"
      image  = var.mcp_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "RAG_PROVIDER"
        value = "mock"
      }

      env {
        name  = "AZURE_OPENAI_ENABLED"
        value = "false"
      }

      env {
        name  = "MCP_HTTP_BIND"
        value = "0.0.0.0"
      }

      env {
        name  = "MCP_HTTP_PORT"
        value = "5090"
      }

      env {
        name  = "MCP_TRUST_INGRESS"
        value = "true"
      }

      # Chosen setting: the MCP server is public. Leave mcp_require_token false.
      # Indexing is blocked in the app (X-Robots-Tag and /robots.txt), not by a token.
      env {
        name  = "MCP_REQUIRE_TOKEN"
        value = var.mcp_require_token ? "true" : "false"
      }

      dynamic "env" {
        for_each = var.mcp_allowed_hosts == "" ? [] : [var.mcp_allowed_hosts]
        content {
          name  = "MCP_ALLOWED_HOSTS"
          value = env.value
        }
      }

      env {
        name  = "FORECAST_SNAPSHOT_PATH"
        value = "/app/fixtures/forecast-snapshot.json"
      }

      env {
        name        = "MCP_API_TOKEN"
        secret_name = "mcp-api-token"
      }

      liveness_probe {
        transport = "HTTP"
        port      = 5090
        path      = "/health"
      }

      readiness_probe {
        transport = "HTTP"
        port      = 5090
        path      = "/health"
      }
    }
  }
}

resource "azurerm_consumption_budget_resource_group" "demo" {
  name              = "budget-bestontheplanet-demo"
  resource_group_id = azurerm_resource_group.main.id
  amount            = 10
  time_grain        = "Monthly"

  time_period {
    start_date = var.budget_start
  }

  notification {
    enabled        = true
    threshold      = 80
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }

  notification {
    enabled        = true
    threshold      = 100
    operator       = "GreaterThan"
    contact_emails = [var.budget_email]
  }
}

# Postgres is not part of v1. The private forecast mode would add a
# flexible server (or Azure Database for PostgreSQL) in this resource group,
# a private DNS zone, and a connection string secret on ca-forecast.
# The public snapshot mode does not need it.
#
# Service Bus is not part of v1. Result ingestion would add a Basic namespace
# and a match-results queue, plus a worker container app with ingress turned
# off. The public snapshot does not consume the queue.

check "custom_domain_certificates" {
  assert {
    condition     = !var.enable_custom_domains || (length(var.forecast_certificate_id) > 0 && length(var.mcp_certificate_id) > 0)
    error_message = "Custom domains need forecast_certificate_id and mcp_certificate_id."
  }
}
