#!/usr/bin/env bash
#
# Build and release the Maxx Medusa backend on the server.
#
# Runs on the VPS. Called by the GitHub Actions workflow over SSH, and safe to
# run by hand:
#
#   ssh root@<server> 'bash /srv/maxx/backend/deploy/deploy.sh'
#
# What it does, in order:
#   1. pulls the branch (the repository is the source of truth for the server)
#   2. installs dependencies
#   3. builds the backend into apps/backend/.medusa/server, after moving the
#      running build aside so a failed build can be rolled back
#   4. re-points the build's `static` folder at the shared uploads directory and
#      copies the environment file into it
#   5. runs pending database migrations
#   6. restarts the systemd unit and waits for /health on 127.0.0.1:$APP_PORT
#
# Any failure after step 3 restores the previous build and restarts the service,
# so a bad push never leaves the store without a backend.

set -Eeuo pipefail

APP_NAME="${APP_NAME:-maxx-backend}"
DEPLOY_ROOT="${DEPLOY_ROOT:-/srv/maxx}"
APP_DIR="${APP_DIR:-$DEPLOY_ROOT/backend}"
STATIC_DIR="${STATIC_DIR:-$DEPLOY_ROOT/static}"
APP_USER="${APP_USER:-maxx}"
APP_PORT="${APP_PORT:-9000}"
BRANCH="${BRANCH:-main}"
SERVICE="${SERVICE:-maxx-backend}"
HEALTH_TRIES="${HEALTH_TRIES:-60}"
# V8 sizes its default heap from the machine's RAM, and this VPS has 1 GB, which
# is not enough for `tsc` plus the admin Vite build. The cap is raised explicitly
# so the build can use the swap that deploy/setup-server.sh creates.
BUILD_HEAP_MB="${BUILD_HEAP_MB:-3072}"

BACKEND_DIR="$APP_DIR/apps/backend"
BUILD_DIR="$BACKEND_DIR/.medusa/server"
PREVIOUS_BUILD_DIR="$BACKEND_DIR/.medusa/server.previous"
ENV_FILE="$BACKEND_DIR/.env"
LOCK_FILE="/var/lock/maxx-backend-deploy.lock"

log() { printf "\n==> %s\n" "$*"; }
die() { printf "\n!! %s\n" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this script as root"
[ -d "$APP_DIR/.git" ] || die "$APP_DIR is not a git checkout - run deploy/setup-server.sh first"
[ -f "$ENV_FILE" ] || die "$ENV_FILE is missing - copy deploy/env.production.example and fill it in"

# One deploy at a time: a second push while a build is running would fight over
# the same output folder.
exec 9>"$LOCK_FILE"
flock -n 9 || die "another deploy is already running (lock: $LOCK_FILE)"

cd "$APP_DIR"

medusa_bin() {
  for candidate in "$APP_DIR/node_modules/.bin/medusa" "$BACKEND_DIR/node_modules/.bin/medusa"; do
    if [ -x "$candidate" ]; then
      printf "%s" "$candidate"
      return 0
    fi
  done
  die "the medusa CLI is not installed - npm ci did not finish"
}

restore_previous_build() {
  if [ -d "$PREVIOUS_BUILD_DIR" ]; then
    log "Restoring the previous build"
    rm -rf "$BUILD_DIR"
    mv "$PREVIOUS_BUILD_DIR" "$BUILD_DIR"
    prepare_runtime
    systemctl restart "$SERVICE" || true
  else
    # Nothing valid to fall back to: leaving the service running would only make
    # it crash-loop against a half-written build folder.
    log "No previous build to restore, stopping $SERVICE"
    systemctl stop "$SERVICE" || true
  fi
}

prepare_runtime() {
  # Uploaded images must survive a deploy, so the build's `static` folder is a
  # symlink to a directory outside the git checkout. Files shipped in the
  # repository (`apps/backend/static`) are copied in without clobbering uploads.
  mkdir -p "$STATIC_DIR"
  if [ -d "$BACKEND_DIR/static" ]; then
    cp -a -n "$BACKEND_DIR/static/." "$STATIC_DIR/" 2>/dev/null || true
  fi
  rm -rf "$BUILD_DIR/static"
  ln -sfn "$STATIC_DIR" "$BUILD_DIR/static"

  chown -R "$APP_USER:$APP_USER" "$STATIC_DIR" "$BUILD_DIR"
  chmod -R u+rwX,go+rX "$BUILD_DIR"

  # `medusa start` runs with the build folder as the working directory, and the
  # config's `loadEnv` looks for .env there. systemd also passes the file as an
  # EnvironmentFile; both point at the same values. Installed last so the
  # recursive chmod above cannot widen the permissions of this copy.
  install -m 600 -o "$APP_USER" -g "$APP_USER" "$ENV_FILE" "$BUILD_DIR/.env"
}

wait_for_health() {
  local attempt code
  for attempt in $(seq 1 "$HEALTH_TRIES"); do
    code="$(curl -s -o /dev/null -m 5 -w "%{http_code}" "http://127.0.0.1:$APP_PORT/health" || true)"
    case "$code" in
      200) return 0 ;;
      000) : ;;
      *) printf "\n   /health answered %s, still waiting\n" "$code" ;;
    esac
    sleep 2
  done
  return 1
}

ensure_certificate() {
  # Best effort: needs the DNS record to point here already. Never fails the
  # deploy, because a certificate problem must not roll back an application fix.
  bash "$APP_DIR/deploy/enable-ssl.sh" || log "TLS step skipped (see the message above)"
}

log "Deploying origin/$BRANCH into $APP_DIR"
git fetch --prune origin "$BRANCH"
git checkout -B "$BRANCH" "origin/$BRANCH" --quiet
git reset --hard "origin/$BRANCH" --quiet
git --no-pager log -1 --pretty="   %h %s"

log "Installing dependencies"
if ! npm ci --no-audit --no-fund; then
  log "npm ci failed, falling back to npm install"
  npm install --no-audit --no-fund
fi

log "Building the backend (a few minutes on a small server)"
if [ -d "$BUILD_DIR" ]; then
  rm -rf "$PREVIOUS_BUILD_DIR"
  mv "$BUILD_DIR" "$PREVIOUS_BUILD_DIR"
fi

if ! ( cd "$BACKEND_DIR" && NODE_OPTIONS="--max-old-space-size=$BUILD_HEAP_MB" "$(medusa_bin)" build ); then
  restore_previous_build
  die "the backend build failed - the previous build is running again"
fi

prepare_runtime

log "Running database migrations"
if ! ( cd "$BACKEND_DIR" && "$(medusa_bin)" db:migrate ); then
  restore_previous_build
  die "db:migrate failed - the previous build is running again"
fi

log "Restarting $SERVICE"
systemctl restart "$SERVICE"

log "Waiting for the backend on 127.0.0.1:$APP_PORT"
if ! wait_for_health; then
  printf "\n   the service log follows\n"
  journalctl -u "$SERVICE" -n 60 --no-pager || true
  restore_previous_build
  die "the new build never answered /health - the previous build is running again"
fi

rm -rf "$PREVIOUS_BUILD_DIR"
ensure_certificate

log "$APP_NAME deployed: $(git rev-parse --short HEAD) is live on port $APP_PORT"
