# Azure plan

Do not run `terraform apply` until you have read [docs/azure-deploy.md](../../docs/azure-deploy.md) and agreed the budget. CI does not apply this, and this repository does not contain Azure credentials.

This directory reads the existing Container Apps environment `cae-golf-assist` in `rg-ukgolfmap-uk-south`. It does not create a new environment. Do not `terraform import` that environment: an import would let a later apply change the golf map.

`terraform validate` checks the files and does not contact Azure. `terraform plan` needs an Azure login. The nightly job is off until `nightly_refresh_enabled` is set. The steps are in [docs/azure-deploy.md](../../docs/azure-deploy.md).
