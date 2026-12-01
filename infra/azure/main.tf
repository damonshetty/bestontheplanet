# Reads the existing Container Apps environment. Does not create one, and does
# not import it into this state. An import would let a later apply change the
# golf map environment. See docs/azure-deploy.md.

data "azurerm_client_config" "current" {}

data "azurerm_subscription" "current" {}

data "azurerm_container_app_environment" "shared" {
  name                = var.container_app_environment_name
  resource_group_name = var.container_app_environment_resource_group_name
}

check "subscription_name" {
  assert {
    condition     = var.allow_other_subscription || data.azurerm_subscription.current.display_name == "Azure subscription 1"
    error_message = "Sign in to the subscription named Azure subscription 1, or set allow_other_subscription only if you mean a different one."
  }
}

check "custom_domain_certificates" {
  assert {
    condition     = !var.enable_custom_domains || (length(var.forecast_certificate_id) > 0 && length(var.mcp_certificate_id) > 0)
    error_message = "Custom domains need forecast_certificate_id and mcp_certificate_id."
  }
}

# min_replicas is a floor for every hour. The cron rule cannot go below it,
# so min_replicas = 1 already means always-on and daytime_warm would not
# scale to zero overnight.
check "warm_choice" {
  assert {
    condition     = !(var.daytime_warm && var.min_replicas == 1)
    error_message = "min_replicas = 1 keeps one replica all night, so daytime_warm cannot scale to zero. Set min_replicas = 0 to use the 07:00-23:00 rule, or set daytime_warm = false to stay warm around the clock."
  }
}

check "nightly_writer" {
  assert {
    condition = !var.nightly_refresh_enabled || (
      var.nightly_writer == "pat" && length(var.github_contents_write_token) >= 20
      ) || (
      var.nightly_writer == "app" && length(var.github_app_id) > 0 && length(var.github_app_installation_id) > 0 && length(var.github_app_private_key) > 40
    )
    error_message = "The nightly job stays off unless nightly_writer is pat or app and the matching secret is set. Do not commit the secret."
  }
}

check "snapshot_read_token" {
  assert {
    condition     = !var.forecast_snapshot_reload || length(var.github_contents_read_token) >= 20
    error_message = "forecast_snapshot_reload needs github_contents_read_token, a fine-grained PAT for this repository with Contents read only. Do not commit it, and do not reuse the write token."
  }
}

locals {
  cors_origins = join(",", var.cors_allowed_origins)
  kill_value   = var.kill_switch ? "true" : "false"
  # Closing the public ingress takes the apps off the internet. The process
  # kill switch still answers health checks and returns 503 for data routes.
  public_ingress = !var.kill_switch
}

resource "azurerm_resource_group" "main" {
  name     = var.resource_group_name
  location = var.location

  tags = {
    project = "bestontheplanet"
    purpose = "public-forecast-demo"
  }
}

resource "azurerm_user_assigned_identity" "apps" {
  name                = "id-bestontheplanet"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = azurerm_resource_group.main.tags
}

resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-bestontheplanet-demo"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  daily_quota_gb      = var.log_daily_quota_gb
  tags                = azurerm_resource_group.main.tags
}

resource "azurerm_application_insights" "main" {
  name                = "appi-bestontheplanet"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  workspace_id        = azurerm_log_analytics_workspace.main.id
  application_type    = "web"
  tags                = azurerm_resource_group.main.tags
}

resource "azurerm_key_vault" "main" {
  name                       = var.key_vault_name
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  purge_protection_enabled   = false
  soft_delete_retention_days = 7
  tags                       = azurerm_resource_group.main.tags
}

resource "azurerm_role_assignment" "deployer_secrets" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "apps_secrets" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.apps.principal_id
}

resource "azurerm_key_vault_secret" "ghcr_token" {
  name         = "ghcr-token"
  value        = var.ghcr_token
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "forecast_api_token" {
  name         = "forecast-api-token"
  value        = var.forecast_api_token
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "mcp_api_token" {
  name         = "mcp-api-token"
  value        = var.mcp_api_token
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "github_contents_write" {
  count        = var.nightly_refresh_enabled && var.nightly_writer == "pat" ? 1 : 0
  name         = "github-contents-write-token"
  value        = var.github_contents_write_token
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "github_app_private_key" {
  count        = var.nightly_refresh_enabled && var.nightly_writer == "app" ? 1 : 0
  name         = "github-app-private-key"
  value        = var.github_app_private_key
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "github_contents_read" {
  count        = var.forecast_snapshot_reload ? 1 : 0
  name         = "github-contents-read-token"
  value        = var.github_contents_read_token
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_key_vault_secret" "app_insights" {
  name         = "appinsights-connection-string"
  value        = azurerm_application_insights.main.connection_string
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [azurerm_role_assignment.deployer_secrets]
}

resource "azurerm_container_app" "forecast" {
  name                         = "ca-forecast"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = data.azurerm_container_app_environment.shared.id
  revision_mode                = "Single"
  tags                         = azurerm_resource_group.main.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  secret {
    name                = "ghcr-token"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.ghcr_token.versionless_id
  }

  secret {
    name                = "forecast-api-token"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.forecast_api_token.versionless_id
  }

  secret {
    name                = "appinsights-connection-string"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.app_insights.versionless_id
  }

  dynamic "secret" {
    for_each = var.forecast_snapshot_reload ? [1] : []
    content {
      name                = "github-contents-read-token"
      identity            = azurerm_user_assigned_identity.apps.id
      key_vault_secret_id = azurerm_key_vault_secret.github_contents_read[0].versionless_id
    }
  }

  registry {
    server               = "ghcr.io"
    username             = var.ghcr_username
    password_secret_name = "ghcr-token"
  }

  ingress {
    external_enabled = local.public_ingress
    target_port      = 8080
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }

    cors {
      allowed_origins    = var.cors_allowed_origins
      allowed_methods    = ["GET", "HEAD", "OPTIONS"]
      allowed_headers    = ["Accept", "Content-Type", "Authorization", "traceparent"]
      max_age_in_seconds = 600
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
    min_replicas = var.min_replicas
    max_replicas = var.max_replicas

    # Defining a cron rule replaces the platform's implicit HTTP rule, so the
    # HTTP rule is repeated here. Ten concurrent requests is Azure's default.
    # The replica count is the higher of the rules, then clamped to min and max.
    # Outside 07:00-23:00 London the cron rule asks for 0 and HTTP can still wake one replica.
    dynamic "custom_scale_rule" {
      for_each = var.daytime_warm ? [1] : []
      content {
        name             = "daytime"
        custom_rule_type = "cron"
        metadata = {
          timezone        = "Europe/London"
          start           = "0 7 * * *"
          end             = "0 23 * * *"
          desiredReplicas = "1"
        }
      }
    }

    dynamic "http_scale_rule" {
      for_each = var.daytime_warm ? [1] : []
      content {
        name                = "http"
        concurrent_requests = "10"
      }
    }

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
        name  = "FORECAST_CORS_ORIGINS"
        value = local.cors_origins
      }

      env {
        name  = "FORECAST_RATE_PER_IP"
        value = tostring(var.rate_limit_per_ip)
      }

      env {
        name  = "FORECAST_RATE_WINDOW_SECONDS"
        value = tostring(var.rate_limit_window_seconds)
      }

      env {
        name  = "PUBLIC_KILL_SWITCH"
        value = local.kill_value
      }

      env {
        name  = "FORECAST_KILL_SWITCH"
        value = local.kill_value
      }

      env {
        name  = "BOTP_OTEL_EXPORTER"
        value = "azure"
      }

      env {
        name        = "FORECAST_API_TOKEN"
        secret_name = "forecast-api-token"
      }

      env {
        name        = "APPLICATIONINSIGHTS_CONNECTION_STRING"
        secret_name = "appinsights-connection-string"
      }

      dynamic "env" {
        for_each = var.forecast_snapshot_reload ? [1] : []
        content {
          name  = "FORECAST_SNAPSHOT_RELOAD"
          value = "github"
        }
      }

      dynamic "env" {
        for_each = var.forecast_snapshot_reload ? [1] : []
        content {
          name  = "FORECAST_GITHUB_REPO"
          value = "damonshetty/bestontheplanet"
        }
      }

      dynamic "env" {
        for_each = var.forecast_snapshot_reload ? [1] : []
        content {
          name  = "FORECAST_SNAPSHOT_GITHUB_PATH"
          value = "services/forecast/snapshot/public.json"
        }
      }

      dynamic "env" {
        for_each = var.forecast_snapshot_reload ? [1] : []
        content {
          name        = "FORECAST_GITHUB_TOKEN"
          secret_name = "github-contents-read-token"
        }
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

  depends_on = [azurerm_role_assignment.apps_secrets]
}

resource "azurerm_container_app" "mcp" {
  name                         = "ca-mcp"
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = data.azurerm_container_app_environment.shared.id
  revision_mode                = "Single"
  tags                         = azurerm_resource_group.main.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  secret {
    name                = "ghcr-token"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.ghcr_token.versionless_id
  }

  secret {
    name                = "mcp-api-token"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.mcp_api_token.versionless_id
  }

  secret {
    name                = "appinsights-connection-string"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.app_insights.versionless_id
  }

  registry {
    server               = "ghcr.io"
    username             = var.ghcr_username
    password_secret_name = "ghcr-token"
  }

  ingress {
    external_enabled = local.public_ingress
    target_port      = 5090
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }

    cors {
      allowed_origins    = var.cors_allowed_origins
      allowed_methods    = ["GET", "HEAD", "POST", "OPTIONS"]
      allowed_headers    = ["Accept", "Content-Type", "Authorization", "traceparent"]
      max_age_in_seconds = 600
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
    min_replicas = var.min_replicas
    max_replicas = var.max_replicas

    dynamic "custom_scale_rule" {
      for_each = var.daytime_warm ? [1] : []
      content {
        name             = "daytime"
        custom_rule_type = "cron"
        metadata = {
          timezone        = "Europe/London"
          start           = "0 7 * * *"
          end             = "0 23 * * *"
          desiredReplicas = "1"
        }
      }
    }

    dynamic "http_scale_rule" {
      for_each = var.daytime_warm ? [1] : []
      content {
        name                = "http"
        concurrent_requests = "10"
      }
    }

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

      env {
        name  = "MCP_REQUIRE_TOKEN"
        value = var.mcp_require_token ? "true" : "false"
      }

      env {
        name  = "MCP_ALLOWED_HOSTS"
        value = var.mcp_allowed_hosts
      }

      env {
        name  = "MCP_CORS_ORIGINS"
        value = local.cors_origins
      }

      env {
        name  = "MCP_HTTP_RATE_PER_IP"
        value = tostring(var.rate_limit_per_ip)
      }

      env {
        name  = "MCP_HTTP_RATE_WINDOW_SECONDS"
        value = tostring(var.rate_limit_window_seconds)
      }

      env {
        name  = "MCP_RATE_LIMIT"
        value = tostring(var.rate_limit_per_ip)
      }

      env {
        name  = "MCP_RATE_WINDOW_SECONDS"
        value = tostring(var.rate_limit_window_seconds)
      }

      env {
        name  = "PUBLIC_KILL_SWITCH"
        value = local.kill_value
      }

      env {
        name  = "MCP_KILL_SWITCH"
        value = local.kill_value
      }

      env {
        name  = "FORECAST_SNAPSHOT_PATH"
        value = "/app/snapshot/public.json"
      }

      env {
        name  = "BOTP_OTEL_EXPORTER"
        value = "azure"
      }

      env {
        name        = "MCP_API_TOKEN"
        secret_name = "mcp-api-token"
      }

      env {
        name        = "APPLICATIONINSIGHTS_CONNECTION_STRING"
        secret_name = "appinsights-connection-string"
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

  depends_on = [azurerm_role_assignment.apps_secrets]
}

# Off unless nightly_refresh_enabled is true. A run refreshes Cricsheet, scores
# finished matches, locks new fixtures, and commits the result to the repository.
# 05:20 UTC is before the Monday Pages check at 06:20, so that check sees the commit.
resource "azurerm_container_app_job" "refresh" {
  count                        = var.nightly_refresh_enabled ? 1 : 0
  name                         = "caj-cricsheet-refresh"
  location                     = azurerm_resource_group.main.location
  resource_group_name          = azurerm_resource_group.main.name
  container_app_environment_id = data.azurerm_container_app_environment.shared.id
  replica_timeout_in_seconds   = 3600
  replica_retry_limit          = 0
  tags                         = azurerm_resource_group.main.tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.apps.id]
  }

  secret {
    name                = "ghcr-token"
    identity            = azurerm_user_assigned_identity.apps.id
    key_vault_secret_id = azurerm_key_vault_secret.ghcr_token.versionless_id
  }

  dynamic "secret" {
    for_each = var.nightly_writer == "pat" ? [1] : []
    content {
      name                = "github-contents-write-token"
      identity            = azurerm_user_assigned_identity.apps.id
      key_vault_secret_id = azurerm_key_vault_secret.github_contents_write[0].versionless_id
    }
  }

  dynamic "secret" {
    for_each = var.nightly_writer == "app" ? [1] : []
    content {
      name                = "github-app-private-key"
      identity            = azurerm_user_assigned_identity.apps.id
      key_vault_secret_id = azurerm_key_vault_secret.github_app_private_key[0].versionless_id
    }
  }

  registry {
    server               = "ghcr.io"
    username             = var.ghcr_username
    password_secret_name = "ghcr-token"
  }

  schedule_trigger_config {
    # 05:20 UTC. NCRONTAB is six fields: second minute hour day month weekday.
    cron_expression          = "0 20 5 * * *"
    parallelism              = 1
    replica_completion_count = 1
  }

  template {
    container {
      name   = "refresh"
      image  = var.refresh_image
      cpu    = 0.5
      memory = "1Gi"

      command = ["npm"]
      args    = ["run", "refresh:nightly"]

      env {
        name  = "RAG_PROVIDER"
        value = "mock"
      }

      env {
        name  = "AZURE_OPENAI_ENABLED"
        value = "false"
      }

      env {
        name  = "SITE_NOINDEX"
        value = "true"
      }

      env {
        name  = "NIGHTLY_WRITER"
        value = var.nightly_writer
      }

      env {
        name  = "GITHUB_REPOSITORY"
        value = "damonshetty/bestontheplanet"
      }

      env {
        name  = "GITHUB_BRANCH"
        value = "main"
      }

      dynamic "env" {
        for_each = var.nightly_writer == "pat" ? [1] : []
        content {
          name        = "GITHUB_CONTENTS_TOKEN"
          secret_name = "github-contents-write-token"
        }
      }

      dynamic "env" {
        for_each = var.nightly_writer == "app" ? [1] : []
        content {
          name  = "GITHUB_APP_ID"
          value = var.github_app_id
        }
      }

      dynamic "env" {
        for_each = var.nightly_writer == "app" ? [1] : []
        content {
          name  = "GITHUB_APP_INSTALLATION_ID"
          value = var.github_app_installation_id
        }
      }

      dynamic "env" {
        for_each = var.nightly_writer == "app" ? [1] : []
        content {
          name        = "GITHUB_APP_PRIVATE_KEY"
          secret_name = "github-app-private-key"
        }
      }
    }
  }

  depends_on = [azurerm_role_assignment.apps_secrets]
}

resource "azurerm_consumption_budget_resource_group" "demo" {
  name              = "budget-bestontheplanet-demo"
  resource_group_id = azurerm_resource_group.main.id
  amount            = var.budget_amount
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
