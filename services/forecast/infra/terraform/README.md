# Forecast infrastructure sketch

This Terraform is a picture of a later Azure deploy. It has no backend. It has not been initialised, planned, or applied, and it must not be. Running `terraform plan` or `terraform apply` would talk to a real subscription.

The module `modules/log_analytics` creates the resource group and a Log Analytics workspace. The other modules hang off that group:

| Module | What the sketch describes |
| --- | --- |
| `log_analytics` | Resource group and a 30-day Log Analytics workspace. |
| `app_insights` | Workspace-based Application Insights. The connection string is an output marked sensitive. Nothing in git has a real connection string. |
| `service_bus` | A **Basic** namespace, one queue named `match-results`, and `max_delivery_count = 3`. Basic includes the dead-letter sub-queue. It does not include topics. |
| `key_vault` | RBAC vault. Database URL, Service Bus connection string and the App Insights connection string are secret names. The database URL is a variable with no default. |
| `container_apps` | An environment, a user-assigned identity, an API with **internal** ingress, and a worker with no ingress. Secrets come from Key Vault. |

The API ingress is internal so the forecast service is not a public site. The Next.js app, `SITE_NOINDEX`, `BOTP_READONLY` and `BOTP_ENABLED_SPORTS` are outside this stack.

## Before anyone applies this

1. Damon agrees the subscription, the region and the monthly cost.
2. Put the database URL in a secret manager. Do not commit it, and do not pass it on a command line that gets logged.
3. Build the API and worker images in a registry the Container Apps environment can pull.
4. Point Container Apps at those images. The `ghcr.io/example/...` defaults are placeholders.
5. Run migrations as a release step. The local process migrates on startup so `docker compose up` works. A shared production database should not rely on every replica migrating itself.
6. Set `APPLICATIONINSIGHTS_CONNECTION_STRING` from Key Vault. The code already reads that variable and does nothing when it is empty.
7. Keep the queue on Basic until there is a measured reason to pay for Standard or Premium.

The Container Apps environment is attached to the Log Analytics workspace by id. The workspace primary key stays an output of the resource-group module for a later diagnostic setting. It is not written into a file.
