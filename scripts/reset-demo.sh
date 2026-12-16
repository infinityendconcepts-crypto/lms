#!/usr/bin/env bash
set -euo pipefail

# Resets the LMS to the seeded demo state.
# Intended to run on the production server via cron (midnight UTC).
# - Syncs code to origin/main (GitHub demo state)
# - Resets DB data via Prisma seed
# - Resets seeded upload files
# - Rebuilds/restarts only when code changed

APP_DIR="${APP_DIR:-/var/www/lms}"
LOG_FILE="${LOG_FILE:-/var/log/lms-demo-reset.log}"
BRANCH="${BRANCH:-main}"
LOCK_FILE="${LOCK_FILE:-/var/lock/lms-demo-reset.lock}"

mkdir -p "$(dirname "$LOG_FILE")"
exec >>"$LOG_FILE" 2>&1

echo "==> $(date -u '+%Y-%m-%dT%H:%M:%SZ') demo reset starting"

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "==> another reset is running; exiting"
  exit 0
fi

cd "$APP_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

BEFORE="$(git rev-parse HEAD 2>/dev/null || echo none)"

git fetch origin "$BRANCH"
git reset --hard "origin/$BRANCH"
git clean -fd --exclude=.env --exclude=storage/uploads

AFTER="$(git rev-parse HEAD)"

if [ "$BEFORE" != "$AFTER" ]; then
  echo "==> code updated $BEFORE -> $AFTER"
  npm install --no-audit --no-fund
  NODE_OPTIONS="--max-old-space-size=3072" npm run build
  npx prisma db push --skip-generate
else
  echo "==> code unchanged at $AFTER"
fi

# Reset uploaded files to demo-only state, then reseed DB + seed files.
rm -rf storage/uploads
mkdir -p storage/uploads

npm run db:seed

systemctl restart lms

echo "==> $(date -u '+%Y-%m-%dT%H:%M:%SZ') demo reset complete"
