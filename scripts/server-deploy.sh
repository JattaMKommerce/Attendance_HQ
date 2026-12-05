#!/bin/bash
# Runs ON THE SERVER, from the repo copy in ~/repos/hrms: builds this checkout and switches the live
# HRMS to it. Started by server-autodeploy.sh when main changes (see DEPLOYMENT.md).
#
# Steps: build (backend packages + web app), back up the database, swap the new code in, restart,
# check /api/health. If the check fails, the previous version is put back.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
D="$HOME/domains/jattamkommerce.com"
A="$D/hrms_backend/hrms-backend"     # API app (Passenger starts app.js; keeps .env, uploads/)
WEB="$D/public_html/hrms"            # web app (static; keeps .htaccess)
B="$HOME/backups/hrms-auto-$(date +%Y%m%d-%H%M%S)"
export VITE_API_URL="${VITE_API_URL:-https://hrms.jattamkommerce.com/api}"

echo "[build] $(git -C "$REPO" log -1 --format='%h %s')"
(cd "$REPO/backend" && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
(cd "$REPO/backend" && node -e "require('./src/app')" > /dev/null)   # fails here if the code cannot load
(cd "$REPO/frontend" && npm ci --include=dev --no-audit --no-fund --loglevel=error \
  && npx vite build --logLevel error --outDir "$REPO/.build/web" --emptyOutDir)
cp "$REPO/backend/public/jmk-hrms.apk" "$REPO/.build/web/jmk-hrms.apk"
cp "$WEB/.htaccess" "$REPO/.build/web/.htaccess"
rm -rf "$A/src.new" "$A/node_modules.new" "$WEB.new"
cp -a "$REPO/backend/src" "$A/src.new"
cp -a "$REPO/backend/node_modules" "$A/node_modules.new"
cp -a "$REPO/.build/web" "$WEB.new"

echo "[backup] $B"
mkdir -p "$B"
envval() { grep "^$1=" "$A/.env" | head -1 | cut -d= -f2- | sed "s/^[\"']//; s/[\"']\$//"; }
DB_PORT_VALUE="$(envval DB_PORT)"
MYSQL_PWD="$(envval DB_PASSWORD)" mysqldump --single-transaction --routines --triggers \
  -h "$(envval DB_HOST)" -P "${DB_PORT_VALUE:-3306}" -u "$(envval DB_USER)" "$(envval DB_NAME)" 2>/dev/null \
  | gzip > "$B/hrms-database.sql.gz"

restart() {
  mkdir -p "$A/tmp" && touch "$A/tmp/restart.txt"
  pkill -f "lsnode:$A" 2>/dev/null || true
}
healthy() {
  for _ in 1 2 3 4 5 6 7 8; do
    curl -s -m 30 https://hrms.jattamkommerce.com/api/health | grep -q '"database":"connected"' && return 0
    sleep 5
  done
  return 1
}

echo "[switch] putting the new version live"
mv "$A/src" "$B/src" && mv "$A/src.new" "$A/src"
mv "$A/node_modules" "$B/node_modules" && mv "$A/node_modules.new" "$A/node_modules"
cp "$A/package.json" "$A/package-lock.json" "$B/" 2>/dev/null || true
cp "$REPO/backend/package.json" "$REPO/backend/package-lock.json" "$A/"
cp "$REPO/backend/public/jmk-hrms.apk" "$A/public/jmk-hrms.apk"
mv "$WEB" "$B/web-hrms" && mv "$WEB.new" "$WEB"
restart

if healthy; then
  rm -rf "$B/node_modules"
  # Keep the last 5 automatic backups.
  ls -1dt "$HOME"/backups/hrms-auto-* 2>/dev/null | tail -n +6 | xargs -r rm -rf
  echo "[done] live: $(curl -s -m 15 https://hrms.jattamkommerce.com/api/health)"
else
  echo "[rollback] the new version did not start; putting the previous one back"
  rm -rf "$A/src" "$A/node_modules" "$WEB"
  mv "$B/src" "$A/src" && mv "$B/node_modules" "$A/node_modules" && mv "$B/web-hrms" "$WEB"
  cp "$B/package.json" "$B/package-lock.json" "$A/" 2>/dev/null || true
  restart
  healthy && echo "[rollback] previous version is live again" || echo "[rollback] site still unhealthy: check it now"
  exit 1
fi
