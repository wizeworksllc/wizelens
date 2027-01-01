#!/usr/bin/env bash
# Reads WizeLens secrets from Key Vault into files for kubectl. Usage: vault-env.sh <vault> <out-dir>
set -euo pipefail
VAULT="$1"; OUT="$2"
umask 077
mkdir -p "$OUT"
: > "$OUT/cloud.env"

# Vault names allow no `_`, so DATABASE_URL is stored as DATABASE-URL.
read_secret() { az keyvault secret show --vault-name "$VAULT" --name "${1//_/-}" --query value -o tsv 2>/dev/null; }

# A missing one of these fails the deploy, because each breaks sign-in or data, not one feature.
required=(DATABASE_URL WIZELENS_CLOUD_AUTH_SECRET WIZELENS_CLOUD_SETUP_TOKEN)
# Each missing one turns off one feature: email (reset, invites, alerts), bounce handling, OIDC single sign-on, or self-tracing.
optional=(WIZELENS_CLOUD_RESEND_API_KEY WIZELENS_CLOUD_RESEND_WEBHOOK_SECRET WIZELENS_CLOUD_SMTP_URL WIZELENS_CLOUD_SSO_ORIGINS WIZELENS_CLOUD_SELF_TOKEN)

missing=()
for name in "${required[@]}"; do
  if value=$(read_secret "$name"); then printf '%s=%s\n' "$name" "$value" >> "$OUT/cloud.env"; else missing+=("${name//_/-}"); fi
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "::error::Missing required secrets in $VAULT: ${missing[*]}. See deploy/README.md."
  exit 1
fi
for name in "${optional[@]}"; do
  if value=$(read_secret "$name"); then printf '%s=%s\n' "$name" "$value" >> "$OUT/cloud.env"; echo "optional secret present: $name"; fi
done

# Alert notices in the iPhone and iPad apps (APNs): all three or none. The .p8 key is stored on one line, with \n for its line ends.
apns=(WIZELENS_CLOUD_APNS_KEY WIZELENS_CLOUD_APNS_KEY_ID WIZELENS_CLOUD_APNS_TEAM_ID)
apns_lines=()
for name in "${apns[@]}"; do
  if value=$(read_secret "$name"); then apns_lines+=("$name=${value//$'\n'/\\n}"); fi
done
if [ ${#apns_lines[@]} -eq ${#apns[@]} ]; then
  printf '%s\n' "${apns_lines[@]}" >> "$OUT/cloud.env"
  echo "app notices: APNs secrets present"
elif [ ${#apns_lines[@]} -gt 0 ]; then
  echo "::warning::Only ${#apns_lines[@]} of the 3 APNs secrets are in $VAULT (${apns[*]//_/-}); app notices stay off."
fi

# Billing (Stripe): all three or none. None keeps billing off; a partial set would stop the cloud, so it is skipped with a warning.
stripe=(WIZELENS_CLOUD_STRIPE_SECRET_KEY WIZELENS_CLOUD_STRIPE_WEBHOOK_SECRET WIZELENS_CLOUD_STRIPE_PRICES)
stripe_lines=()
for name in "${stripe[@]}"; do
  if value=$(read_secret "$name"); then stripe_lines+=("$name=$value"); fi
done
if [ ${#stripe_lines[@]} -eq ${#stripe[@]} ]; then
  printf '%s\n' "${stripe_lines[@]}" >> "$OUT/cloud.env"
  echo "billing: Stripe secrets present"
elif [ ${#stripe_lines[@]} -gt 0 ]; then
  echo "::warning::Only ${#stripe_lines[@]} of the 3 Stripe secrets are in $VAULT (${stripe[*]//_/-}); billing stays off."
fi

# For the db-role Job only, never the app. printf '%s' keeps out the newline az adds, which psql would reject.
printf '%s' "$(read_secret DATABASE_ADMIN_URL)" > "$OUT/admin-url"
printf '%s' "$(read_secret WIZELENS_APP_PASSWORD)" > "$OUT/app-password"
[ -s "$OUT/admin-url" ] && [ -s "$OUT/app-password" ] || { echo "::error::DATABASE-ADMIN-URL or WIZELENS-APP-PASSWORD missing in $VAULT."; exit 1; }

# ClickHouse (telemetry, scale mode). Terraform writes its password and the backup connection, so both are required.
ch_password=$(read_secret WIZELENS_CLICKHOUSE_PASSWORD) || { echo "::error::WIZELENS-CLICKHOUSE-PASSWORD missing in $VAULT. Apply sparx.works terraform/envs/azure/wizelens-clickhouse.tf first."; exit 1; }
printf 'CLICKHOUSE_PASSWORD=%s\n' "$ch_password" > "$OUT/clickhouse.env"
printf '%s' "$(read_secret WIZELENS_BACKUP_BLOB_CONNECTION)" > "$OUT/backup-connection"
[ -s "$OUT/backup-connection" ] || { echo "::error::WIZELENS-BACKUP-BLOB-CONNECTION missing in $VAULT."; exit 1; }
# The cloud moves its telemetry to ClickHouse only once a person sets WIZELENS-CLICKHOUSE-ENABLED to "true", after copy-telemetry (README).
if [ "$(read_secret WIZELENS_CLICKHOUSE_ENABLED || true)" = "true" ]; then
  printf 'WIZELENS_CLOUD_CLICKHOUSE_URL=http://wizelens:%s@clickhouse:8123/wizelens\n' "$ch_password" >> "$OUT/cloud.env"
  echo "scale mode: telemetry in ClickHouse"
fi

# The fingerprint that restarts the cloud pod when a secret changes.
sha256sum "$OUT/cloud.env" | cut -c1-16 > "$OUT/env-hash"
