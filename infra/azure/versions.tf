terraform {
  required_version = ">= 1.6.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.14"
    }
  }
}

# No backend. State stays in the Cloud Shell home directory. Do not commit it.
provider "azurerm" {
  features {}
}
