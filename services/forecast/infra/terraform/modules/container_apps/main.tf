variable "name" {
  type = string
}

variable "location" {
  type = string
}

variable "resource_group_name" {
  type = string
}

variable "workspace_id" {
  type = string
}

variable "identity_id" {
  type = string
}

variable "api_image" {
  type = string
}

variable "worker_image" {
  type = string
}

variable "database_secret_id" {
  type = string
}

variable "servicebus_secret_id" {
  type = string
}

variable "app_insights_secret_id" {
  type = string
}

resource "azurerm_container_app_environment" "this" {
  name                       = var.name
  location                   = var.location
  resource_group_name        = var.resource_group_name
  log_analytics_workspace_id = var.workspace_id
}

resource "azurerm_container_app" "api" {
  name                         = "forecast-api"
  container_app_environment_id = azurerm_container_app_environment.this.id
  resource_group_name          = var.resource_group_name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [var.identity_id]
  }

  secret {
    name                = "forecast-database-url"
    identity            = var.identity_id
    key_vault_secret_id = var.database_secret_id
  }

  secret {
    name                = "appinsights-connection-string"
    identity            = var.identity_id
    key_vault_secret_id = var.app_insights_secret_id
  }

  ingress {
    external_enabled = false
    target_port      = 8080
    transport        = "http"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    container {
      name   = "api"
      image  = var.api_image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name        = "FORECAST_DATABASE_URL"
        secret_name = "forecast-database-url"
      }

      env {
        name        = "APPLICATIONINSIGHTS_CONNECTION_STRING"
        secret_name = "appinsights-connection-string"
      }
    }
  }
}

resource "azurerm_container_app" "worker" {
  name                         = "forecast-worker"
  container_app_environment_id = azurerm_container_app_environment.this.id
  resource_group_name          = var.resource_group_name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [var.identity_id]
  }

  secret {
    name                = "forecast-database-url"
    identity            = var.identity_id
    key_vault_secret_id = var.database_secret_id
  }

  secret {
    name                = "servicebus-connection-string"
    identity            = var.identity_id
    key_vault_secret_id = var.servicebus_secret_id
  }

  secret {
    name                = "appinsights-connection-string"
    identity            = var.identity_id
    key_vault_secret_id = var.app_insights_secret_id
  }

  template {
    container {
      name   = "worker"
      image  = var.worker_image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name        = "FORECAST_DATABASE_URL"
        secret_name = "forecast-database-url"
      }

      env {
        name        = "FORECAST_BUS_CONNECTION_STRING"
        secret_name = "servicebus-connection-string"
      }

      env {
        name        = "APPLICATIONINSIGHTS_CONNECTION_STRING"
        secret_name = "appinsights-connection-string"
      }
    }
  }
}

output "api_fqdn" {
  value = azurerm_container_app.api.ingress[0].fqdn
}
