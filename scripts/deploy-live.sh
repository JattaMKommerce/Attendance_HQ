#!/bin/bash
# Deploy this working copy to the live HRMS (https://hrms.jattamkommerce.com) over SSH.
#
#   scripts/deploy-live.sh
#
# Live layout on Hostinger (shared account that also hosts other sites; touch only these):
#   ~/domains/jattamkommerce.com/hrms_backend/hrms-backend   API app (Passenger, starts app.js;
#                                                             keeps .env, uploads/, storage/)
#   ~/domains/jattamkommerce.com/public_html/hrms             web app (static; keeps .htaccess)
# Steps: back up the database and both folders, build the web app, upload to staging folders,
# install packages there, swap them in, restart, check /api/health. The previous code is kept in
# ~/backups/hrms-<time>/ for rollback.
set -euo pipefail

SSH_HOST="u605028047@82.29.163.148"
SSH="ssh -p 65002 -o BatchMode=yes"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TS="$(date +%Y%m%d-%H%M%S)"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT

echo "1/5 Backing up the live database and folders..."
$SSH "$SSH_HOST" "set -e; B=~/backups/hrms-$TS; mkdir -p \$B; D=~/domains/jattamkommerce.com
  cd \$D/hrms_backend/hrms-backend
  g(){ grep \"^\$1=\" .env | head -1 | cut -d= -f2- | sed \"s/^[\\\"']//; s/[\\\"']\\\$//\"; }
  export MYSQL_PWD=\"\$(g DB_PASSWORD)\"; P=\$(g DB_PORT)
  mysqldump --single-transaction --routines --triggers -h \"\$(g DB_HOST)\" -P \"\${P:-3306}\" -u \"\$(g DB_USER)\" \"\$(g DB_NAME)\" 2>/dev/null | gzip > \$B/hrms-database.sql.gz
  tar --exclude=hrms-backend/node_modules --exclude=hrms-backend/uploads -czf \$B/hrms-backend-folder.tar.gz -C \$D/hrms_backend hrms-backend
  tar -czf \$B/hrms-web-folder.tar.gz -C \$D/public_html hrms
  echo \"   saved in \$B\""

echo "2/5 Building the web app..."
(cd "$ROOT/frontend" && npx vite build --outDir "$BUILD/web" --emptyOutDir --logLevel error)
cp "$ROOT/backend/public/jmk-hrms.apk" "$BUILD/web/jmk-hrms.apk"   # the current signed release

echo "3/5 Uploading to staging folders and installing packages..."
$SSH "$SSH_HOST" "mkdir -p ~/domains/jattamkommerce.com/hrms_backend/staging/public ~/domains/jattamkommerce.com/staging-web"
rsync -az --delete -e "$SSH" "$ROOT/backend/src" "$ROOT/backend/package.json" "$ROOT/backend/package-lock.json" \
  "$ROOT/backend/ecosystem.config.js" "$SSH_HOST:domains/jattamkommerce.com/hrms_backend/staging/"
rsync -az -e "$SSH" "$ROOT/backend/public/jmk-hrms.apk" "$SSH_HOST:domains/jattamkommerce.com/hrms_backend/staging/public/"
rsync -az --delete -e "$SSH" "$BUILD/web/" "$SSH_HOST:domains/jattamkommerce.com/staging-web/"
$SSH "$SSH_HOST" "cd ~/domains/jattamkommerce.com/hrms_backend/staging && npm ci --omit=dev --no-audit --no-fund --loglevel=error"

echo "4/5 Switching the live site to the new version..."
$SSH "$SSH_HOST" "set -e; D=~/domains/jattamkommerce.com; A=\$D/hrms_backend/hrms-backend; ST=\$D/hrms_backend/staging; OLD=~/backups/hrms-$TS/previous
  mkdir -p \$OLD
  mv \$A/src \$A/node_modules \$OLD/
  mv \$ST/src \$ST/node_modules \$A/
  cp \$ST/package.json \$ST/package-lock.json \$ST/ecosystem.config.js \$A/
  cp \$ST/public/jmk-hrms.apk \$A/public/jmk-hrms.apk
  cp \$D/public_html/hrms/.htaccess \$D/staging-web/.htaccess
  mv \$D/public_html/hrms \$OLD/web-hrms
  mv \$D/staging-web \$D/public_html/hrms
  rm -rf \$ST \$OLD/node_modules
  mkdir -p \$A/tmp && touch \$A/tmp/restart.txt
  pkill -f \"lsnode:\$A\" 2>/dev/null || true"

echo "5/5 Checking the live site..."
for i in 1 2 3 4 5 6; do
  HEALTH="$(curl -s -m 30 https://hrms.jattamkommerce.com/api/health || true)"
  if echo "$HEALTH" | grep -q '"database":"connected"'; then
    echo "   $HEALTH"
    echo "Done. Previous version and backups: ~/backups/hrms-$TS on the server."
    exit 0
  fi
  sleep 5
done
echo "The live site did not report healthy. Roll back from ~/backups/hrms-$TS/previous on the server." >&2
exit 1
