terraform {
  required_version = ">= 1.6.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

# No backend block on purpose. Do not add remote state, and do not run plan or apply.
provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}
