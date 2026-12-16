#!/usr/bin/env bash
set -euo pipefail

# Installs the nightly demo reset cron on the production server.
# Usage: sudo bash scripts/install-demo-reset-cron.sh

APP_DIR="${APP_DIR:-/var/www/lms}"
CRON_FILE="/etc/cron.d/lms-demo-reset"
LOG_FILE="/var/log/lms-demo-reset.log"

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "run as root (sudo)" >&2
  exit 1
fi

install -d -m 0755 "$(dirname "$LOG_FILE")"
touch "$LOG_FILE"
chmod 0644 "$LOG_FILE"

cat > "$CRON_FILE" <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Reset LMS to demo state every day at midnight UTC.
0 0 * * * root cd $APP_DIR && APP_DIR=$APP_DIR LOG_FILE=$LOG_FILE /bin/bash $APP_DIR/scripts/reset-demo.sh
CRON

chmod 0644 "$CRON_FILE"

echo "Installed $CRON_FILE"
echo "Log: $LOG_FILE"
echo "Current schedule:"
cat "$CRON_FILE"
