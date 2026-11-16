variable "subscription_id" {
  type        = string
  description = "Azure subscription. There is no default, so a casual plan has nothing to target."
}

variable "location" {
  type        = string
  description = "Azure region for the sketch. The operator is in the UK."
  default     = "uksouth"
}

variable "name_prefix" {
  type        = string
  description = "Short prefix for resource names."
  default     = "botpforecast"
}

variable "api_image" {
  type        = string
  description = "Container image for the forecast API. Supply a registry reference at deploy time."
  default     = "ghcr.io/example/botp-forecast-api:local"
}

variable "worker_image" {
  type        = string
  description = "Container image for the forecast worker."
  default     = "ghcr.io/example/botp-forecast-worker:local"
}

variable "forecast_database_url" {
  type        = string
  sensitive   = true
  description = "Postgres connection string for schema forecast_svc. Do not commit a real value."
}
