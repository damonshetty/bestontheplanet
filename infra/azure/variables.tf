variable "location" {
  type        = string
  description = "Region for the new resources. Must match cae-golf-assist. The free trial allows one Container Apps environment per region, so this plan does not create another."
  default     = "uksouth"
}

variable "resource_group_name" {
  type        = string
  description = "Resource group created for Best on the Planet. The golf map group is only read, so its environment is left alone."
  default     = "rg-bestontheplanet-uk-south"
}

variable "container_app_environment_name" {
  type        = string
  description = "Existing Container Apps environment. This plan reads it. It does not create one."
  default     = "cae-golf-assist"

  validation {
    condition     = var.container_app_environment_name == "cae-golf-assist"
    error_message = "Reuse cae-golf-assist. Do not point this plan at a new environment."
  }
}

variable "container_app_environment_resource_group_name" {
  type        = string
  description = "Resource group that already holds cae-golf-assist."
  default     = "rg-ukgolfmap-uk-south"

  validation {
    condition     = var.container_app_environment_resource_group_name == "rg-ukgolfmap-uk-south"
    error_message = "cae-golf-assist lives in rg-ukgolfmap-uk-south."
  }
}

variable "allow_other_subscription" {
  type        = bool
  description = "Leave false. True skips the check that the signed-in subscription is named Azure subscription 1."
  default     = false
}

variable "forecast_image" {
  type        = string
  description = "Forecast image. Nothing is pushed until the image workflow is enabled."
  default     = "ghcr.io/damonshetty/bestontheplanet-forecast:demo"
}

variable "mcp_image" {
  type        = string
  description = "MCP image. Nothing is pushed until the image workflow is enabled."
  default     = "ghcr.io/damonshetty/bestontheplanet-mcp:demo"
}

variable "refresh_image" {
  type        = string
  description = "Image for the optional nightly refresh. The job is off unless nightly_refresh_enabled is true. The image-push workflow builds it when BOTP_PUSH_IMAGES is true. CI builds it and does not push it."
  default     = "ghcr.io/damonshetty/bestontheplanet-live:demo"
}

variable "ghcr_username" {
  type        = string
  description = "GitHub username that can pull the images. Entered at the prompt. Not stored in git."
  default     = "damonshetty"
}

variable "ghcr_token" {
  type        = string
  description = "GitHub personal access token with read:packages, used only to pull images. Entered at the prompt. Stored in Key Vault, not in git."
  sensitive   = true
}

variable "forecast_api_token" {
  type        = string
  description = "Bearer token for the forecast routes that stay closed in snapshot mode. Entered at the prompt. Stored in Key Vault, not in git."
  sensitive   = true
}

variable "mcp_api_token" {
  type        = string
  description = "Bearer token used only if MCP_REQUIRE_TOKEN is later set true. Entered at the prompt. Stored in Key Vault, not in git."
  sensitive   = true
}

variable "mcp_allowed_hosts" {
  type        = string
  description = "Semicolon-separated Host allow-list for the MCP server. * lets the Azure hostname through. After the first apply, set this to the mcp_fqdn output plus mcp.bestontheplanet.org if you use that name."
  default     = "*"
}

variable "mcp_require_token" {
  type        = bool
  description = "The MCP read tools are public, so this stays false. Either way, every response sends X-Robots-Tag: noindex, nofollow."
  default     = false
}

variable "cors_allowed_origins" {
  type        = list(string)
  description = "Browser origins allowed to call the two apps. Localhost is not included."
  default = [
    "https://bestontheplanet.org",
    "https://www.bestontheplanet.org",
  ]

  validation {
    condition     = length(var.cors_allowed_origins) > 0 && alltrue([for origin in var.cors_allowed_origins : startswith(origin, "https://")])
    error_message = "CORS origins must be https addresses."
  }
}

variable "rate_limit_per_ip" {
  type        = number
  description = "Requests per client address per window. The address is the first X-Forwarded-For value, and only when the peer is the Container Apps ingress."
  default     = 60

  validation {
    condition     = var.rate_limit_per_ip >= 1 && var.rate_limit_per_ip <= 600
    error_message = "Per-client limit must be between 1 and 600."
  }
}

variable "rate_limit_window_seconds" {
  type        = number
  description = "Length of the per-client rate-limit window."
  default     = 60
}

variable "min_replicas" {
  type        = number
  description = "Minimum replicas on both ca-forecast and ca-mcp. 0 scales to zero. 1 keeps one replica of each app running so the first request is not a cold start. Put 1 in terraform.tfvars if you already set this with az containerapp update, or the next apply sets it back to 0."
  default     = 0

  validation {
    condition     = var.min_replicas == 0 || var.min_replicas == 1
    error_message = "min_replicas must be 0 or 1. max_replicas stays 1."
  }
}

variable "max_replicas" {
  type        = number
  description = "Maximum replicas. Stays 1."
  default     = 1

  validation {
    condition     = var.max_replicas == 1
    error_message = "This demo runs at most one replica."
  }
}

variable "daytime_warm" {
  type        = bool
  description = "When true, both apps keep one replica from 07:00 to 23:00 Europe/London and can scale to zero overnight if min_replicas is 0. Off by default. Do not combine with min_replicas = 1."
  default     = false
}

variable "kill_switch" {
  type        = bool
  description = "When true, both apps return 503 for data routes and close their public ingress. Health checks stay up. Apply again with false to bring them back."
  default     = false
}

variable "nightly_refresh_enabled" {
  type        = bool
  description = "Create the nightly refresh job. Off by default. When true, the job commits scores to the repository. It does not deploy by itself."
  default     = false
}

variable "nightly_writer" {
  type        = string
  description = "How the nightly job commits. Empty while the job is off. pat uses github_contents_write_token. app uses the GitHub App id, installation id and private key. Do not commit those secrets."
  default     = ""

  validation {
    condition     = contains(["", "pat", "app"], var.nightly_writer)
    error_message = "nightly_writer must be empty, pat, or app."
  }
}

variable "github_contents_write_token" {
  type        = string
  description = "Fine-grained PAT for this repository only, Contents read and write, nothing else. Used only when nightly_writer is pat. Stored in Key Vault. Empty while the job is off, so plan does not ask for it."
  default     = ""
  sensitive   = true
}

variable "github_app_id" {
  type        = string
  description = "GitHub App id. Used only when nightly_writer is app. Not a secret. The app is installed on this repository with Contents read and write only."
  default     = ""
}

variable "github_app_installation_id" {
  type        = string
  description = "GitHub App installation id for this repository. Used only when nightly_writer is app."
  default     = ""
}

variable "github_app_private_key" {
  type        = string
  description = "GitHub App private key PEM. Used only when nightly_writer is app. Stored in Key Vault. Empty while that mode is off."
  default     = ""
  sensitive   = true
}

variable "forecast_snapshot_reload" {
  type        = bool
  description = "When true, ca-forecast reloads services/forecast/snapshot/public.json from the repository once an hour. Off by default, so the app keeps the snapshot baked into the image."
  default     = false
}

variable "github_contents_read_token" {
  type        = string
  description = "Fine-grained PAT for this repository only, Contents read only. Used only when forecast_snapshot_reload is true. Stored in Key Vault. Do not reuse the write token."
  default     = ""
  sensitive   = true
}

variable "budget_amount" {
  type        = number
  description = "Monthly budget in the subscription's billing currency. Default 10, meant as £10. A free-trial subscription often bills in US dollars, so confirm the currency in Cost Management before you rely on the figure."
  default     = 10

  validation {
    condition     = var.budget_amount > 0 && var.budget_amount <= 10
    error_message = "Keep the monthly budget at 10 or less."
  }
}

variable "budget_email" {
  type        = string
  description = "Address that receives the budget notifications. No default. Type it at the prompt. Do not commit it."
  sensitive   = true

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "budget_email must look like an email address. Do not commit the address."
  }
}

variable "budget_start" {
  type        = string
  description = "UTC start of the budget, on the first day of the current or a future month."
  default     = "2026-12-01T00:00:00Z"

  validation {
    condition     = can(regex("^[0-9]{4}-[0-9]{2}-01T00:00:00Z$", var.budget_start))
    error_message = "budget_start must be midnight UTC on the first of a month, for example 2026-12-01T00:00:00Z."
  }
}

variable "enable_custom_domains" {
  type        = bool
  description = "Bind api. and mcp.bestontheplanet.org. Off until DNS and a certificate exist."
  default     = false
}

variable "forecast_certificate_id" {
  type        = string
  description = "Container Apps certificate resource id for api.bestontheplanet.org. Required only when custom domains are on."
  default     = ""
}

variable "mcp_certificate_id" {
  type        = string
  description = "Container Apps certificate resource id for mcp.bestontheplanet.org. Required only when custom domains are on."
  default     = ""
}

variable "log_daily_quota_gb" {
  type        = number
  description = "Log Analytics daily ingestion cap for the new workspace. The default is a tenth of a gigabyte so a noisy day stops itself."
  default     = 0.1

  validation {
    condition     = var.log_daily_quota_gb > 0 && var.log_daily_quota_gb <= 1
    error_message = "Keep the daily log cap at 1 GB or less."
  }
}

variable "key_vault_name" {
  type        = string
  description = "Globally unique Key Vault name. Change it if Azure says the name is taken."
  default     = "kv-botp-uks-demo"

  validation {
    condition     = length(var.key_vault_name) >= 3 && length(var.key_vault_name) <= 24 && can(regex("^[a-zA-Z][a-zA-Z0-9-]+$", var.key_vault_name))
    error_message = "Key Vault names are 3 to 24 letters, digits and hyphens, and start with a letter."
  }
}
