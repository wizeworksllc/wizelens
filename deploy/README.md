# Deploy

WizeLens runs on the shared sparx AKS cluster (`aks-sparx-prod-cus`, group `rg-sparx-prod-cus`, region `centralus`) in its own `wizelens` namespace.

| Host | What | Service |
| --- | --- | --- |
| `wizelens.com` | Marketing site and docs (static files, nginx) | `site` |
| `www.wizelens.com`, `wizelens.dev`, `www.wizelens.dev` | 301 to `https://wizelens.com` (in Caddy) | none |
| `app.wizelens.com` | WizeLens Cloud | `cloud` |
| `mcp.wizelens.com` | Cloud's MCP endpoint and its OAuth metadata (`/`, `/mcp`, `/.well-known/*`); sign-in stays on `app` | `cloud` |

## Collector recipe for users

`helm/wizelens-collector` and `collector/host.yaml` are not part of this deployment. They are the OpenTelemetry Collector
recipe that users run to send host and Kubernetes metrics to a hub or the cloud (see `site/content/docs/kubernetes.md`).
The workflow does not apply them.

## Where each piece lives

| Piece | Where |
| --- | --- |
| Key Vault, CI identity, roles | `sparx.works/terraform/bootstrap-azure/wizelens.tf` (a person applies it) |
| Postgres 18 server, generated secrets | `sparx.works/terraform/envs/azure/wizelens.tf` (the sparx release applies it) |
| TLS and routing | `sparx.works/k8s/ingress/Caddyfile` |
| TLS allow-list | `sparx.works/wizeworks/services/api-rest/src/routes/internal/domain-check.ts` |
| Public DNS (Cloudflare) | `sparx.works/terraform/modules/dns/wizelens.tf` |
| Workloads | this folder: `k8s/base`, `k8s/overlays/production`, `k8s/jobs` |
| Pipeline | `.github/workflows/deploy.yml`, after CI passes on `main` |

There is no Ingress object. The shared Caddy in `sparx-prod` sends traffic to the Services here.

## What a deploy does

1. Builds the site, then pushes `wizelens-cloud` and `wizelens-site` to GHCR, tagged `sha-<commit>`.
2. Signs in to Azure with GitHub OIDC. No password is stored in GitHub.
3. Reads the secrets from Key Vault into two Kubernetes Secrets: `cloud-env` (the app) and `db-admin` (the role Job only).
4. Runs the `db-role` Job, which makes the `wizelens_app` database role. The app migrates its own tables when it starts.
5. Applies the manifests with the images pinned to the commit, then waits for both rollouts.

The cloud runs as two Deployments (`WIZELENS_CLOUD_ROLE`):

- `cloud` (web): 2 pods, `RollingUpdate` one at a time, so a deploy never stops ingest. They answer the API, the
  dashboard, MCP, and ingest, which they put in the NATS queue. Rate limits are shared through Postgres (`rate_counts`).
- `cloud-worker`: 1 pod, `Recreate`. It writes the queue to ClickHouse and Postgres, settles traces, and runs every
  job (alerts, mail, uptime, retention). While it restarts, ingest waits in NATS. It tells web pods about new data
  over NATS, so open dashboards still refresh.

Every pod migrates Postgres at start under a lock. With a rolling deploy, the old version runs beside the new one for a
minute: a migration must not break the version before it (add first, remove a release later).

## First-time setup, in this order

1. **Bootstrap (a person, once).** From `sparx.works/terraform/bootstrap-azure`: `terraform apply -var="subscription_id=$(az account show --query id -o tsv)"`. It makes the vault, the identity, and the roles.
2. **Repository variables.** Run the four commands from `terraform output wizelens_github_setup` in that folder.
3. **Merge the sparx.works change.** Its release makes the Postgres server and writes every required secret into the vault, including `WIZELENS-CLOUD-AUTH-SECRET`. Terraform writes that one once and never changes it, because it encrypts 2FA secrets. To rotate it, set `2:<new>,1:<old>` in the vault.
4. **Merge to `main` here.** The Deploy workflow runs after CI.
5. **Make the two GHCR packages public**, once, after the first push: GitHub, Packages, `wizelens-cloud` and `wizelens-site`, Package settings, Change visibility. The cluster pulls without a pull secret, so until then the pods show `ImagePullBackOff`. Then run Deploy again from the Actions tab.
6. **DNS.** Move `wizelens.com` and `wizelens.dev` to Cloudflare, then set `wizelens_dns_enabled = true` in `sparx.works/terraform/envs/azure/ingress.tf`. The steps are in that variable's description.
7. **The first account.** Read the token, then open the cloud and use it:

   ```bash
   az keyvault secret show --vault-name kv-wizelens-prod-cus --name WIZELENS-CLOUD-SETUP-TOKEN --query value -o tsv
   ```

8. **Email with Resend.** Mail goes out as `WizeLens Hello <hello@updates.wizelens.com>` (`WIZELENS_CLOUD_MAIL_FROM` in the production overlay), and replies go to `hello@wizelens.com` (`WIZELENS_CLOUD_MAIL_REPLY_TO`).
   1. In Resend, add the domain `updates.wizelens.com` (a sending subdomain, so the main domain keeps its own mail setup) and put its DNS records in Cloudflare. Wait until Resend says it is verified.
   2. Make an API key with "Sending access" for that domain only, and store it:
      `az keyvault secret set --vault-name kv-wizelens-prod-cus --name WIZELENS-CLOUD-RESEND-API-KEY --value <re_...>`
   3. Add a webhook to `https://app.wizelens.com/_wizelens/api/mail/resend` with the events `email.bounced` and `email.complained`.
      Store its signing secret: `az keyvault secret set --vault-name kv-wizelens-prod-cus --name WIZELENS-CLOUD-RESEND-WEBHOOK-SECRET --value <whsec_...>`
   4. Run Deploy from the Actions tab. The log line `Mail        Resend` shows it is on.

## ClickHouse (telemetry in scale mode)

Spans, logs, metrics, and their stats can live in ClickHouse (`k8s/base/clickhouse.yaml`), so heavy searches never slow sign-in, keys, or alerts. Postgres keeps accounts and settings. The plan and the reasons are in `docs/SEARCH-PLAN.md`.

| Piece | Where |
| --- | --- |
| Password, backup storage account (14-day expiry) | `sparx.works/terraform/envs/azure/wizelens-clickhouse.tf` |
| StatefulSet (one node, 64 Gi premium disk), config, NetworkPolicy | `k8s/base/clickhouse.yaml` |
| Nightly `BACKUP DATABASE` to Azure Blob, 03:17 UTC, held to 25 MB/s so ClickHouse keeps answering | `k8s/base/clickhouse-backup.yaml` |
| The switch | the vault secret `WIZELENS-CLICKHOUSE-ENABLED` (`true` = scale mode) |

### Switching on, in this order

1. **Apply the sparx.works change** (its release, or `terraform apply` in `terraform/envs/azure`). It writes `WIZELENS-CLICKHOUSE-PASSWORD` and `WIZELENS-BACKUP-BLOB-CONNECTION`.
2. **Deploy WizeLens** (merge to `main`). ClickHouse starts, empty. The cloud still keeps telemetry in Postgres.
3. **Copy the existing telemetry**, once, from the cloud pod (Postgres and ClickHouse are only reachable inside the cluster):

   ```bash
   PW=$(az keyvault secret show --vault-name kv-wizelens-prod-cus --name WIZELENS-CLICKHOUSE-PASSWORD --query value -o tsv)
   kubectl -n wizelens exec deploy/cloud -- sh -c \
     "node /app/dist/cli.js copy-telemetry --database \"\$DATABASE_URL\" --clickhouse 'http://wizelens:$PW@clickhouse:8123/wizelens'"
   ```

   Projects already copied are skipped, so a second run is safe.

   If the cloud was switched on first (step 4 before step 3, for example because Postgres was too busy), ClickHouse already
   holds the new data, so add `--force` to copy into those projects too. Run a forced copy once only: a second one counts the
   metrics twice.
4. **Turn it on:** `az keyvault secret set --vault-name kv-wizelens-prod-cus --name WIZELENS-CLICKHOUSE-ENABLED --value true`, then run Deploy from the Actions tab. The log shows `Telemetry   ClickHouse`, and the copied traces settle within minutes.
5. **Check:** the Search page and a 30-day Overview answer, and `kubectl -n wizelens logs deploy/cloud` has no ClickHouse errors.

To go back, set the secret to `false` and deploy: the cloud reads Postgres again (without what arrived while ClickHouse was on).

### Backups and restore

Check last night's backup: `kubectl -n wizelens get jobs -l app=clickhouse-backup`. To restore one (it replaces the database):

```bash
PW=$(az keyvault secret show --vault-name kv-wizelens-prod-cus --name WIZELENS-CLICKHOUSE-PASSWORD --query value -o tsv)
CONN=$(az keyvault secret show --vault-name kv-wizelens-prod-cus --name WIZELENS-BACKUP-BLOB-CONNECTION --query value -o tsv)
kubectl -n wizelens scale deploy/cloud --replicas=0
kubectl -n wizelens exec statefulset/clickhouse -- clickhouse-client -u wizelens --password "$PW" --query \
  "DROP DATABASE IF EXISTS wizelens SYNC; RESTORE DATABASE wizelens FROM AzureBlobStorage('$CONN', 'clickhouse-backups', 'wizelens/2026-10-19')"
kubectl -n wizelens scale deploy/cloud --replicas=1
```

### Size

ClickHouse asks for 200m CPU and 1 Gi, and may use up to 3 Gi (the user pool was 84% reserved before it came; 2026-10-18). It runs on the `user` node pool (sparx.works `main.tf`). If it needs more, grow `node_size` there and the limit here together. Grow the disk by raising the claim: `kubectl -n wizelens patch pvc data-clickhouse-0 -p '{"spec":{"resources":{"requests":{"storage":"128Gi"}}}}'`.

## Ingest queue (NATS JetStream)

Accepted ingest batches wait in NATS JetStream (`k8s/base/nats.yaml`, one pod, 10 Gi disk) until the cloud writes
them. It is WizeLens's own server, never sparx's. The cloud reaches it at `nats://wizelens:<password>@nats:4222`
(`WIZELENS_CLOUD_QUEUE_URL` in `cloud.yaml`); a NetworkPolicy lets only cloud pods in. The password is the
`nats-auth` secret, made once by the deploy workflow and then kept; it is not in Key Vault.

- Streams: `INGEST` (work, subjects `ingest.p.0`..`7`, capped at 6 GB; full means ingest answers 503 + Retry-After)
  and `INGEST_DEAD` (batches that failed 5 writes, kept 7 days). The cloud makes and updates both when it starts.
- Behind? The cloud logs `ingest queue: N batches wait ..., oldest S s` once a minute while the oldest waits over 10 s.
- Look inside: `kubectl -n wizelens exec nats-0 -- wget -qO- localhost:8222/jsz?streams=1`.
- Self-hosted installs keep the memory queue (the default) unless they set `WIZELENS_CLOUD_QUEUE_URL`.

## The cloud traces itself

With `WIZELENS-CLOUD-SELF-TOKEN` in Key Vault (an ingest key of a project in the WizeLens organization), every cloud pod
sends its own dashboard and API calls, logs, and process metrics to the web pods (`http://cloud`), and the worker adds
queue gauges: `wizelens.ingest.queue.messages`, `.bytes`, `.oldest_age`, `.dead`. Services: `wizelens-cloud-web` and
`wizelens-cloud-worker`. Intake (ingest, OTLP, browser data, health, the change stream) is never traced, and calls
outside a request are not traced, so the cloud never traces taking in its own data. Without the secret it is off.

## Secrets in `kv-wizelens-prod-cus`

Vault names cannot hold `_`, so `DATABASE_URL` is stored as `DATABASE-URL`.

| Name | Required | Who sets it |
| --- | --- | --- |
| `DATABASE-URL`, `DATABASE-ADMIN-URL`, `WIZELENS-APP-PASSWORD`, `WIZELENS-CLOUD-SETUP-TOKEN` | yes | Terraform |
| `WIZELENS-CLOUD-AUTH-SECRET` | yes | Terraform, once; never changed after that |
| `WIZELENS-CLICKHOUSE-PASSWORD`, `WIZELENS-BACKUP-BLOB-CONNECTION` | yes | Terraform (`wizelens-clickhouse.tf`) |
| `WIZELENS-CLICKHOUSE-ENABLED` | no: without `true`, telemetry stays in Postgres | a person, after copying (see ClickHouse above) |
| `WIZELENS-CLOUD-RESEND-API-KEY` | no: without it (or SMTP) there is no password reset, invite, or alert email | a person |
| `WIZELENS-CLOUD-RESEND-WEBHOOK-SECRET` | no: without it, addresses that bounce keep getting mail | a person |
| `WIZELENS-CLOUD-SMTP-URL` | no: SMTP in place of Resend (never set both) | a person |
| `WIZELENS-CLOUD-SSO-ORIGINS` | no: without it there is no OIDC single sign-on | a person |
| `WIZELENS-CLOUD-APNS-KEY`, `WIZELENS-CLOUD-APNS-KEY-ID`, `WIZELENS-CLOUD-APNS-TEAM-ID` | no: all three send alert notices to the iPhone and iPad apps; without them the apps work with no notices | a person, from the Apple Developer site (see `apple/README.md`) |
| `WIZELENS-CLOUD-STRIPE-SECRET-KEY`, `WIZELENS-CLOUD-STRIPE-WEBHOOK-SECRET`, `WIZELENS-CLOUD-STRIPE-PRICES` | no: all three turn billing on; without them every organization is unlimited (a partial set is skipped with a warning) | a person, from `wizelens-cloud stripe-setup` |

A deploy fails if a required secret is missing. After you add or change a secret, run Deploy from the Actions tab. The pod restarts only when the secrets change.

## Checks

```bash
kubectl -n wizelens get pods
kubectl -n wizelens logs deploy/cloud --tail=50
kubectl -n wizelens run curl --rm -it --restart=Never --image=curlimages/curl -- curl -s http://cloud/healthz
```
