#!/usr/bin/env bash
#
# Weekly housekeeping for the backend host.
#
# The 1 GB VPS that runs this backend fills up quietly: journald, the npm cache,
# the apt cache and build leftovers all grow on their own. This script keeps them
# bounded so the disk never becomes the reason a deploy fails.
#
# Installed as `maxx-prune.service` + `maxx-prune.timer` by deploy/setup-server.sh,
# and safe to run by hand at any time:
#
#   bash /srv/maxx/backend/deploy/prune.sh

set -Eeuo pipefail

APP_DIR="${APP_DIR:-/srv/maxx/backend}"
MEDUSA_DIR="$APP_DIR/apps/backend/.medusa"
JOURNAL_MAX="${JOURNAL_MAX:-200M}"
NPM_CACHE_MAX_MB="${NPM_CACHE_MAX_MB:-400}"

log() { printf "\n==> %s\n" "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "!! run this script as root" >&2; exit 1; }

log "Disk before"
df -h / | awk 'NR == 2 { printf "   %s used of %s (%s)\n", $3, $2, $5 }'

# 1. systemd journal. Measured at 2.8 GB after a few months of deploys; the cap
#    in /etc/systemd/journald.conf.d/maxx.conf stops it coming back.
log "Vacuuming the journal to $JOURNAL_MAX"
journalctl --vacuum-size="$JOURNAL_MAX" || true

# 2. Build leftovers: the rollback copy, an interrupted upload and the
#    admin-only output format nothing in production uses.
log "Removing build leftovers"
rm -rf "$MEDUSA_DIR/server.previous" "$MEDUSA_DIR/.incoming" "$MEDUSA_DIR/admin" \
       "$MEDUSA_DIR/cache" "$MEDUSA_DIR/client"

# 3. apt package cache, rebuilt on demand by the next install.
log "Cleaning the apt cache"
apt-get clean || true

# 4. npm cache. Kept when it helps installs, dropped when it grows past the cap.
cache_mb="$(du -sm /root/.npm 2>/dev/null | awk '{print $1}' || echo 0)"
if [ "${cache_mb:-0}" -gt "$NPM_CACHE_MAX_MB" ]; then
  log "npm cache is ${cache_mb}MB, clearing it"
  rm -rf /root/.npm/_cacache
else
  log "npm cache is ${cache_mb:-0}MB, leaving it alone"
fi

# 5. git housekeeping, so the checkout does not accumulate loose objects.
log "Running git gc"
git -C "$APP_DIR" gc --auto --quiet || true

log "Disk after"
df -h / | awk 'NR == 2 { printf "   %s used of %s (%s)\n", $3, $2, $5 }'
