output "resource_group_name" {
  value = module.platform.resource_group_name
}

output "servicebus_namespace_id" {
  value = module.service_bus.namespace_id
}

output "api_fqdn" {
  value       = module.container_apps.api_fqdn
  description = "Internal ingress only. This hostname is not a public site."
}

output "app_insights_connection_string" {
  value     = module.app_insights.connection_string
  sensitive = true
}
