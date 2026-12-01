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

run "nightly_job_stays_off" {
  command = plan

  assert {
    condition     = length(azurerm_container_app_job.refresh) == 0
    error_message = "The nightly job is off unless nightly_refresh_enabled is true."
  }

  assert {
    condition     = length(azurerm_key_vault_secret.github_contents_write) == 0
    error_message = "The write token is not stored while the job is off."
  }

  assert {
    condition     = length(azurerm_key_vault_secret.github_contents_read) == 0
    error_message = "The read token is not stored while snapshot reload is off."
  }

  assert {
    condition     = length([for env in azurerm_container_app.forecast.template[0].container[0].env : env if env.name == "FORECAST_SNAPSHOT_RELOAD"]) == 0
    error_message = "ca-forecast keeps the snapshot baked into the image."
  }
}

run "rejects_nightly_without_a_writer" {
  command = plan

  variables {
    nightly_refresh_enabled = true
  }

  expect_failures = [
    check.nightly_writer,
  ]
}

run "nightly_job_commits_with_a_pat" {
  command = plan

  variables {
    nightly_refresh_enabled     = true
    nightly_writer              = "pat"
    github_contents_write_token = "test-only-not-a-token"
  }

  assert {
    condition     = length(azurerm_container_app_job.refresh) == 1
    error_message = "The nightly job is created when the switch and the writer are set."
  }

  assert {
    condition     = azurerm_container_app_job.refresh[0].schedule_trigger_config[0].cron_expression == "0 20 5 * * *"
    error_message = "The job runs at 05:20 UTC, before the Monday Pages check."
  }

  assert {
    condition     = one(azurerm_container_app_job.refresh[0].template[0].container).args[1] == "refresh:nightly"
    error_message = "The job runs the refresh script, which commits when a token is present."
  }

  assert {
    condition     = azurerm_key_vault_secret.github_contents_write[0].name == "github-contents-write-token"
    error_message = "The write token is stored in Key Vault under that name."
  }

  assert {
    condition = one([
      for env in one(azurerm_container_app_job.refresh[0].template[0].container).env : env
      if env.name == "GITHUB_CONTENTS_TOKEN"
    ]).secret_name == "github-contents-write-token"
    error_message = "The job reads the write token from Key Vault, not from a plain value."
  }
}

run "forecast_reloads_when_asked" {
  command = plan

  variables {
    forecast_snapshot_reload   = true
    github_contents_read_token = "test-only-not-a-token"
  }

  assert {
    condition = one([
      for env in azurerm_container_app.forecast.template[0].container[0].env : env
      if env.name == "FORECAST_SNAPSHOT_RELOAD"
    ]).value == "github"
    error_message = "Reload stays off unless the switch is on, and then the value is exactly github."
  }

  assert {
    condition = one([
      for env in azurerm_container_app.forecast.template[0].container[0].env : env
      if env.name == "FORECAST_GITHUB_TOKEN"
    ]).secret_name == "github-contents-read-token"
    error_message = "ca-forecast reads the snapshot with a Key Vault secret, not a plain token."
  }
}

run "rejects_reload_without_a_token" {
  command = plan

  variables {
    forecast_snapshot_reload = true
  }

  expect_failures = [
    check.snapshot_read_token,
  ]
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
