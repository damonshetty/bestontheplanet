output "resource_group" {
  value = azurerm_resource_group.main.name
}

output "container_app_environment" {
  description = "Existing environment this plan reads and does not manage."
  value       = data.azurerm_container_app_environment.shared.name
}

output "forecast_fqdn" {
  value = azurerm_container_app.forecast.ingress[0].fqdn
}

output "mcp_fqdn" {
  value = azurerm_container_app.mcp.ingress[0].fqdn
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}

output "log_analytics_workspace_id" {
  value = azurerm_log_analytics_workspace.main.id
}

output "application_insights_name" {
  value = azurerm_application_insights.main.name
}

output "managed_identity_client_id" {
  value = azurerm_user_assigned_identity.apps.client_id
}

output "kill_switch" {
  value = var.kill_switch
}

output "nightly_refresh_enabled" {
  value = var.nightly_refresh_enabled
}

output "nightly_writer" {
  value = var.nightly_writer
}

output "forecast_snapshot_reload" {
  value = var.forecast_snapshot_reload
}
