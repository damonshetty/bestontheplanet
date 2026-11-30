variable "resource_group_name" {
  type        = string
  description = "Resource group for the public demonstration."
  default     = "rg-bestontheplanet-uk-south"
}

variable "location" {
  type        = string
  description = "Azure region. The default is UK South."
  default     = "uksouth"
}

variable "forecast_image" {
  type        = string
  description = "Forecast image. Nothing is pushed until the registry step is enabled."
  default     = "ghcr.io/damonshetty/bestontheplanet-forecast:demo"
}

variable "mcp_image" {
  type        = string
  description = "MCP image. Nothing is pushed until the registry step is enabled."
  default     = "ghcr.io/damonshetty/bestontheplanet-mcp:demo"
}

variable "ghcr_username" {
  type        = string
  description = "GitHub username or org that can pull the images. Entered at the prompt. Not stored in git."
  sensitive   = true
}

variable "ghcr_token" {
  type        = string
  description = "GitHub personal access token with read:packages. Entered at the prompt. Not stored in git."
  sensitive   = true
}

variable "forecast_api_token" {
  type        = string
  description = "Bearer token for forecast admin, evaluation and price routes. Entered at the prompt."
  sensitive   = true
}

variable "mcp_api_token" {
  type        = string
  description = "Bearer token used only when MCP_REQUIRE_TOKEN is true."
  sensitive   = true
}

variable "mcp_allowed_hosts" {
  type        = string
  description = "Optional semicolon-separated Host allow-list for the MCP server. Empty keeps the image default of localhost and loopback. Set this to include mcp.bestontheplanet.org before that name is served."
  default     = ""
}

variable "mcp_require_token" {
  type        = bool
  description = "Damon chose a public MCP server, so this stays false. True would require a bearer token on /mcp. Either way, every response sends X-Robots-Tag: noindex, nofollow."
  default     = false
}

variable "budget_email" {
  type        = string
  description = "Address that receives the £10 monthly budget notifications."
}

variable "budget_start" {
  type        = string
  description = "UTC start of the budget, on the first day of a month."
  default     = "2026-12-01T00:00:00Z"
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
  description = "Log Analytics daily ingestion cap."
  default     = 1
}
