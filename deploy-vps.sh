#!/usr/bin/env bash
# RIXOS one-command VPS deployment (Hostinger KVM 1 or any Docker host).
# Usage:  cp .env.production.example .env.production   # fill real values first
#         ./deploy-vps.sh
set -euo pipefail
cd "$(dirname "$0")"

COMPOSE="docker compose -f docker-compose.vps.yml --env-file .env.production"

if [ ! -f .env.production ]; then
  echo "ERROR: .env.production missing. Copy .env.production.example and fill real values."
  exit 1
fi
set -a; # shellcheck disable=SC1091
source .env.production
set +a
: "${POSTGRES_USER:=rixos}" "${POSTGRES_DB:=rixos_db}"
if [ -z "${POSTGRES_PASSWORD:-}" ] || [ "${POSTGRES_PASSWORD}" = "change_me_strong_postgres_password" ]; then
  echo "ERROR: set a strong POSTGRES_PASSWORD in .env.production first."
  exit 1
fi
case "${COMPANY_DEPOSIT_WALLET_ADDRESS:-}" in
  0x????????????????????????????????????????) ;;
  "") echo "WARNING: COMPANY_DEPOSIT_WALLET_ADDRESS is empty — deposits config will fail closed until set." ;;
  *) echo "ERROR: COMPANY_DEPOSIT_WALLET_ADDRESS must be 0x + 40 hex chars."; exit 1 ;;
esac

echo "==> Building images (first build on KVM 1 can take 15-30 minutes)..."
$COMPOSE build

echo "==> Starting PostgreSQL..."
$COMPOSE up -d postgres
for i in $(seq 1 30); do
  if $COMPOSE exec -T postgres pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then break; fi
  sleep 2
done

echo "==> Fresh-DB baseline check..."
MIGRATION_COUNT="$($COMPOSE exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
  "SELECT count(*) FROM _prisma_migrations" 2>/dev/null | tr -d '[:space:]' || echo 0)"
if [ -z "$MIGRATION_COUNT" ] || [ "$MIGRATION_COUNT" = "0" ]; then
  echo "    Fresh database: syncing schema with db push, then marking existing migrations as applied..."
  $COMPOSE run --rm api ./apps/api/node_modules/.bin/prisma db push \
    --schema=apps/api/prisma/schema.prisma --skip-generate
  for d in apps/api/prisma/migrations/*/; do
    name="$(basename "$d")"
    $COMPOSE run --rm api ./apps/api/node_modules/.bin/prisma migrate resolve --applied "$name" \
      --schema=apps/api/prisma/schema.prisma || true
  done
  echo "    Baseline done. Future migrations will run via migrate deploy on api start."
else
  echo "    Existing database with $MIGRATION_COUNT migration(s) — skipping baseline."
fi

if [ -n "${DOMAIN:-}" ]; then
  echo "==> Using DOMAIN=$DOMAIN for Caddy (HTTPS)"
  sed -i "s|^:80 {|${DOMAIN}, www.${DOMAIN} {|" Caddyfile
fi

echo "==> Starting all services..."
$COMPOSE up -d

echo "==> Service status:"
$COMPOSE ps

DOMAIN_VALUE="${DOMAIN:-}"
if [ -n "$DOMAIN_VALUE" ]; then
  echo "==> Checking https://$DOMAIN_VALUE/portal/login ..."
  sleep 5
  curl -sk -o /dev/null -w 'portal login HTTP:%{http_code}\n' "https://$DOMAIN_VALUE/portal/login" || true
  curl -sk -o /dev/null -w 'api via /api/auth/me HTTP:%{http_code} (401 expected when signed out)\n' "https://$DOMAIN_VALUE/api/auth/me" || true
else
  echo "==> Checking http://localhost/portal/login ..."
  sleep 5
  curl -s -o /dev/null -w 'portal login HTTP:%{http_code}\n' http://localhost/portal/login || true
  curl -s -o /dev/null -w 'api via /api/auth/me HTTP:%{http_code} (401 expected when signed out)\n' http://localhost/api/auth/me || true
fi
echo "Done. Logs: $COMPOSE logs -f api"
