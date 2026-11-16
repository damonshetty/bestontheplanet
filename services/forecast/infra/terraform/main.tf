# SKETCH ONLY. This stack has not been initialised, planned, or applied.
# It describes a private forecast service. It does not publish a page and it does not change the Next.js site.

module "platform" {
  source   = "./modules/log_analytics"
  name     = "${var.name_prefix}-rg"
  location = var.location
}

module "app_insights" {
  source              = "./modules/app_insights"
  name                = "${var.name_prefix}-appi"
  location            = module.platform.location
  resource_group_name = module.platform.resource_group_name
  workspace_id        = module.platform.workspace_id
}

module "service_bus" {
  source              = "./modules/service_bus"
  name                = "${var.name_prefix}-sb"
  location            = module.platform.location
  resource_group_name = module.platform.resource_group_name
}

resource "azurerm_user_assigned_identity" "forecast" {
  name                = "${var.name_prefix}-id"
  location            = module.platform.location
  resource_group_name = module.platform.resource_group_name
}

module "key_vault" {
  source                  = "./modules/key_vault"
  name                    = "${var.name_prefix}-kv"
  location                = module.platform.location
  resource_group_name     = module.platform.resource_group_name
  tenant_id               = data.azurerm_client_config.current.tenant_id
  identity_principal_id   = azurerm_user_assigned_identity.forecast.principal_id
  forecast_database_url   = var.forecast_database_url
  servicebus_connection   = module.service_bus.primary_connection_string
  app_insights_connection = module.app_insights.connection_string
}

module "container_apps" {
  source                 = "./modules/container_apps"
  name                   = "${var.name_prefix}-cae"
  location               = module.platform.location
  resource_group_name    = module.platform.resource_group_name
  workspace_id           = module.platform.workspace_id
  identity_id            = azurerm_user_assigned_identity.forecast.id
  api_image              = var.api_image
  worker_image           = var.worker_image
  database_secret_id     = module.key_vault.database_secret_id
  servicebus_secret_id   = module.key_vault.servicebus_secret_id
  app_insights_secret_id = module.key_vault.app_insights_secret_id
}

data "azurerm_client_config" "current" {}
