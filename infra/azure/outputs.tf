output "resource_group" {
  value = azurerm_resource_group.main.name
}

output "forecast_fqdn" {
  value = azurerm_container_app.forecast.ingress[0].fqdn
}

output "mcp_fqdn" {
  value = azurerm_container_app.mcp.ingress[0].fqdn
}

output "log_analytics_workspace_id" {
  value = azurerm_log_analytics_workspace.main.id
}
