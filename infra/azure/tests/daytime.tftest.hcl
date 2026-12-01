# Plans the module with a fake Azure provider. No login, no secrets, no apply.
# The addresses and ids below are placeholders for the mock, not real accounts.

mock_provider "azurerm" {
  mock_data "azurerm_subscription" {
    defaults = {
      display_name = "Azure subscription 1"
    }
  }

  mock_data "azurerm_client_config" {
    defaults = {
      tenant_id = "00000000-0000-0000-0000-000000000000"
      object_id = "00000000-0000-0000-0000-000000000000"
    }
  }

  mock_data "azurerm_container_app_environment" {
    defaults = {
      id       = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-ukgolfmap-uk-south/providers/Microsoft.App/managedEnvironments/cae-golf-assist"
      name     = "cae-golf-assist"
      location = "uksouth"
    }
  }
}

variables {
  ghcr_token         = "test-only-not-a-token"
  forecast_api_token = "test-only-not-a-token"
  mcp_api_token      = "test-only-not-a-token"
  budget_email       = "not-a-real-address@example.com"
}

run "daytime_cron_on_both_apps" {
  command = plan

  variables {
    min_replicas = 0
    daytime_warm = true
  }

  assert {
    condition     = azurerm_container_app.forecast.template[0].min_replicas == 0
    error_message = "Daytime mode keeps the minimum at 0 so overnight can scale to zero."
  }

  assert {
    condition     = one(azurerm_container_app.forecast.template[0].custom_scale_rule).custom_rule_type == "cron"
    error_message = "ca-forecast should have one cron scale rule."
  }

  assert {
    condition     = one(azurerm_container_app.forecast.template[0].custom_scale_rule).metadata["timezone"] == "Europe/London"
    error_message = "The cron rule should use UK time."
  }

  assert {
    condition     = one(azurerm_container_app.forecast.template[0].custom_scale_rule).metadata["desiredReplicas"] == "1"
    error_message = "The daytime rule should ask for one replica."
  }

  assert {
    condition     = one(azurerm_container_app.mcp.template[0].custom_scale_rule).metadata["start"] == "0 7 * * *"
    error_message = "ca-mcp should use the same 07:00 start."
  }

  assert {
    condition     = one(azurerm_container_app.forecast.template[0].http_scale_rule).concurrent_requests == "10"
    error_message = "The HTTP rule should stay at Azure's default of 10 so a night-time request can still wake one replica."
  }
}

run "rejects_always_on_plus_daytime" {
  command = plan

  variables {
    min_replicas = 1
    daytime_warm = true
  }

  expect_failures = [
    check.warm_choice,
  ]
}
