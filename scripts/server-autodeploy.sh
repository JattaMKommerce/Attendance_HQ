#!/bin/bash
# Checker for automatic deploys. A copy lives on the server at ~/hrms-autodeploy.sh and an hPanel
# cron job runs it every minute:  /bin/bash /home/u605028047/hrms-autodeploy.sh
# When JattaMKommerce/HRMS main has a new commit, it runs scripts/server-deploy.sh from that commit.
# Log: ~/repos/hrms-autodeploy.log. A commit that fails to deploy is not retried; the next one is.
exec 9>"$HOME/repos/.hrms-autodeploy.lock"
flock -n 9 || exit 0                                   # a deploy is already running

export PATH="/opt/alt/alt-nodejs22/root/usr/bin:/usr/local/bin:/usr/bin:/bin"
REPO="$HOME/repos/hrms"
LOG="$HOME/repos/hrms-autodeploy.log"
DONE="$HOME/repos/.hrms-deployed"
FAILED="$HOME/repos/.hrms-failed"

[ -d "$REPO/.git" ] || git clone -q https://github.com/JattaMKommerce/HRMS.git "$REPO" || exit 0
cd "$REPO" || exit 0
git fetch -q origin main 2>/dev/null || exit 0
NEW="$(git rev-parse origin/main)"
[ "$NEW" = "$(cat "$DONE" 2>/dev/null)" ] && exit 0
[ "$NEW" = "$(cat "$FAILED" 2>/dev/null)" ] && exit 0

# Keep the log small.
[ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 1000000 ] && tail -c 200000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"

git reset -q --hard "$NEW"
{
  echo "=== $(date -u '+%Y-%m-%d %H:%M:%S UTC') deploying $(git log -1 --format='%h %s')"
  if bash scripts/server-deploy.sh; then
    echo "$NEW" > "$DONE"; rm -f "$FAILED"; echo "=== OK"
  else
    echo "$NEW" > "$FAILED"; echo "=== FAILED (fix and push again)"
  fi
} >> "$LOG" 2>&1
