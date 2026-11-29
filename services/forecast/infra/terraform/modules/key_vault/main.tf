variable "name" {
  type = string
}

variable "location" {
  type = string
}

variable "resource_group_name" {
  type = string
}

variable "tenant_id" {
  type = string
}

variable "identity_principal_id" {
  type = string
}

variable "forecast_database_url" {
  type      = string
  sensitive = true
}

variable "servicebus_connection" {
  type      = string
  sensitive = true
}

variable "app_insights_connection" {
  type      = string
  sensitive = true
}

resource "azurerm_key_vault" "this" {
  name                       = var.name
  location                   = var.location
  resource_group_name        = var.resource_group_name
  tenant_id                  = var.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  purge_protection_enabled   = true
}

data "azurerm_client_config" "current" {}

resource "azurerm_role_assignment" "deployer" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

resource "azurerm_role_assignment" "secrets_user" {
  scope                = azurerm_key_vault.this.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = var.identity_principal_id
}

resource "azurerm_key_vault_secret" "database" {
  name         = "forecast-database-url"
  value        = var.forecast_database_url
  key_vault_id = azurerm_key_vault.this.id
  depends_on   = [azurerm_role_assignment.deployer]
}

resource "azurerm_key_vault_secret" "servicebus" {
  name         = "servicebus-connection-string"
  value        = var.servicebus_connection
  key_vault_id = azurerm_key_vault.this.id
  depends_on   = [azurerm_role_assignment.deployer]
}

resource "azurerm_key_vault_secret" "app_insights" {
  name         = "appinsights-connection-string"
  value        = var.app_insights_connection
  key_vault_id = azurerm_key_vault.this.id
  depends_on   = [azurerm_role_assignment.deployer]
}

output "id" {
  value = azurerm_key_vault.this.id
}

output "database_secret_id" {
  value = azurerm_key_vault_secret.database.versionless_id
}

output "servicebus_secret_id" {
  value = azurerm_key_vault_secret.servicebus.versionless_id
}

output "app_insights_secret_id" {
  value = azurerm_key_vault_secret.app_insights.versionless_id
}
