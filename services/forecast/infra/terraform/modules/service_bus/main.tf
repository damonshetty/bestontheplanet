variable "name" {
  type = string
}

variable "location" {
  type = string
}

variable "resource_group_name" {
  type = string
}

# Basic SKU. Queues and the built-in dead-letter sub-queue are included.
# Topics, sessions and duplicate detection are not. Do not raise this to Standard or Premium in this sketch.
resource "azurerm_servicebus_namespace" "this" {
  name                = var.name
  location            = var.location
  resource_group_name = var.resource_group_name
  sku                 = "Basic"
}

resource "azurerm_servicebus_queue" "results" {
  name                                    = "match-results"
  namespace_id                            = azurerm_servicebus_namespace.this.id
  lock_duration                           = "PT1M"
  max_delivery_count                      = 3
  dead_lettering_on_message_expiration    = true
  default_message_ttl                     = "PT1H"
}

resource "azurerm_servicebus_namespace_authorization_rule" "app" {
  name         = "forecast-app"
  namespace_id = azurerm_servicebus_namespace.this.id
  listen       = true
  send         = true
  manage       = false
}

output "namespace_id" {
  value = azurerm_servicebus_namespace.this.id
}

output "primary_connection_string" {
  value     = azurerm_servicebus_namespace_authorization_rule.app.primary_connection_string
  sensitive = true
}
