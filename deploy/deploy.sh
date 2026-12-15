#!/usr/bin/env bash
#
# Build and release the Maxx Medusa backend on the server.
#
# Two modes, because a 1 GB VPS should not spend minutes compiling:
#
#   bash deploy/deploy.sh
#       Manual deploy: pull, install, build here, migrate, restart.
#
#   bash deploy/deploy.sh --prebuilt < build.tar.gz
#       What the pipeline does. The build is compiled on the GitHub runner and
#       piped in as a tar of `.medusa/server`, so this machine only unpacks ~13 MB,
#       runs the migrations and restarts. Nothing is compiled locally.
#
# Both modes only install dependencies when `package-lock.json` changed, run the
# heavy steps at the lowest CPU/IO priority so the live API keeps its share of the
# box, clean up their own leftovers, and put the previous build back if the build,
# the migrations or the health check fail.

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
# Only used by the local build path. V8 sizes its default heap from the physical
# RAM (1 GB here) and aborts mid-build without this; 2 GB is enough for `tsc` plus
# the admin bundle while keeping the swap working set small.
BUILD_HEAP_MB="${BUILD_HEAP_MB:-2048}"

PREBUILT=0
if [ "${1:-}" = "--prebuilt" ]; then
  PREBUILT=1
fi

BACKEND_DIR="$APP_DIR/apps/backend"
MEDUSA_DIR="$BACKEND_DIR/.medusa"
BUILD_DIR="$MEDUSA_DIR/server"
INCOMING_DIR="$MEDUSA_DIR/.incoming"
PREVIOUS_BUILD_DIR="$MEDUSA_DIR/server.previous"
ENV_FILE="$BACKEND_DIR/.env"
LOCK_STAMP="$MEDUSA_DIR/package-lock.sha"
LOCK_FILE="/var/lock/maxx-backend-deploy.lock"

# Compiling and installing must never starve the running store or PostgreSQL, so
# every heavy command runs at the lowest scheduling and IO priority.
LOW_PRIORITY=(nice -n 19)
if command -v ionice >/dev/null 2>&1; then
  LOW_PRIORITY=(nice -n 19 ionice -c 3)
fi

log() { printf "\n==> %s\n" "$*"; }
die() { printf "\n!! %s\n" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this script as root"
[ -d "$APP_DIR/.git" ] || die "$APP_DIR is not a git checkout - run deploy/setup-server.sh first"
[ -f "$ENV_FILE" ] || die "$ENV_FILE is missing - copy deploy/env.production.example and fill it in"

# The server runs this file from its own checkout, and the pipeline starts it
# over SSH. A check that fails before the checkout is refreshed therefore runs
# again, unchanged, on every later push - which is how a guard about a missing
# value once blocked the very commit that made the value optional. So refresh the
# checkout first and hand over to the refreshed script once. stdin is left alone,
# so --prebuilt still receives its build archive.
if [ "${MAXX_DEPLOY_SELF_SYNC:-1}" = "1" ]; then
  running_sha="$(git -C "$APP_DIR" rev-parse HEAD 2>/dev/null || true)"
  if git -C "$APP_DIR" fetch --prune origin "$BRANCH" >/dev/null 2>&1; then
    remote_sha="$(git -C "$APP_DIR" rev-parse "origin/$BRANCH" 2>/dev/null || true)"
    if [ -n "$remote_sha" ] && [ "$remote_sha" != "$running_sha" ]; then
      log "Refreshing $APP_DIR to origin/$BRANCH before running the release"
      # Written outside the checkout: the reset further down replaces the file
      # this process is reading.
      self_script="$(mktemp /tmp/maxx-deploy.XXXXXX.sh)"
      if git -C "$APP_DIR" show "origin/$BRANCH:deploy/deploy.sh" >"$self_script"; then
        chmod +x "$self_script"
        exec env MAXX_DEPLOY_SELF_SYNC=0 bash "$self_script" "$@"
      fi
      rm -f "$self_script"
      log "Could not read deploy/deploy.sh from origin/$BRANCH, continuing with this copy"
    fi
  else
    log "git fetch failed, continuing with the local checkout"
  fi
fi

# The file provider builds every upload and product-export URL from the public
# origin, and the dashboard links to that value unchanged: a loopback origin
# releases a build whose images and downloads point at the visitor's own machine.
# Checked before anything is touched, so the build that is serving keeps running.
env_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | sed "s/^['\"]//;s/['\"]$//" | tr -d '\r'
}

# An absolute http(s) URL that is not a loopback address.
is_public_origin() {
  case "$1" in
    http://* | https://*) ;;
    *) return 1 ;;
  esac
  case "$1" in
    *"//localhost"* | *"//127."* | *"//0.0.0.0"* | *"//[::1]"*) return 1 ;;
  esac
  return 0
}

# Same precedence as resolvePublicOrigin() in
# apps/backend/src/lib/public-file-url.ts: BACKEND_URL, then the origins the CORS
# lists already allow - a checkout whose .env was generated before BACKEND_URL
# existed still names the dashboard's public address there.
file_origin="$(env_value BACKEND_URL)"
file_origin_source="BACKEND_URL"
if ! is_public_origin "$file_origin"; then
  file_origin=""
  for candidate in $(printf '%s\n' "$(env_value ADMIN_CORS)" "$(env_value STORE_CORS)" "$(env_value AUTH_CORS)" | tr ',' ' '); do
    if is_public_origin "$candidate"; then
      file_origin="$candidate"
      file_origin_source="the CORS lists"
      break
    fi
  done
fi
[ -n "$file_origin" ] || die "no public origin for file URLs in $ENV_FILE: add BACKEND_URL=https://<this backend's public host> to that file (or list the host in ADMIN_CORS) and run the deploy again - a build released without it links every upload and export to the visitor's own machine"
log "File and export URLs will use $file_origin (from $file_origin_source)"
if [ "$file_origin_source" != "BACKEND_URL" ]; then
  printf "   note: BACKEND_URL in %s is not a public origin. Set it to %s when convenient, so file URLs no longer depend on the CORS lists.\n" "$ENV_FILE" "$file_origin"
fi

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

receive_build() {
  # Reads the tar the pipeline pipes into this script. Done before the pull so
  # the sender is not left blocking while npm works, and into a scratch folder so
  # a broken upload can never touch the build that is currently serving.
  log "Receiving the build from the pipeline"
  rm -rf "$INCOMING_DIR"
  mkdir -p "$INCOMING_DIR"
  if ! tar -xzf - -C "$INCOMING_DIR"; then
    rm -rf "$INCOMING_DIR"
    die "could not read the build archive from stdin - run the script without --prebuilt to build here"
  fi
  if [ ! -f "$INCOMING_DIR/server/medusa-config.js" ]; then
    rm -rf "$INCOMING_DIR"
    die "the uploaded archive does not contain a medusa build"
  fi
}

verify_build_matches_head() {
  # The pipeline writes the commit it built into the archive; releasing a build
  # from another commit would pair new code with old migrations.
  local want have
  want="$(git rev-parse HEAD)"
  have="$(cat "$INCOMING_DIR/server/BUILD_SHA" 2>/dev/null || true)"
  if [ -n "$have" ] && [ "$have" != "$want" ]; then
    rm -rf "$INCOMING_DIR"
    die "the pipeline built $have but the server is on $want - push again"
  fi
}

ensure_dependencies() {
  # 900 MB of node_modules do not need to be rewritten on every push. The
  # lockfile hash is the whole answer to "did the dependency tree change".
  local stamp
  stamp="$(sha256sum "$APP_DIR/package-lock.json" | cut -d" " -f1)"

  if [ -d "$APP_DIR/node_modules" ] && [ -f "$LOCK_STAMP" ] \
     && [ "$(cat "$LOCK_STAMP")" = "$stamp" ]; then
    log "Dependencies unchanged, skipping npm ci"
    return
  fi

  log "Installing dependencies"
  if ! "${LOW_PRIORITY[@]}" npm ci --no-audit --no-fund --prefer-offline; then
    log "npm ci failed, falling back to npm install"
    "${LOW_PRIORITY[@]}" npm install --no-audit --no-fund
  fi
  printf "%s" "$stamp" > "$LOCK_STAMP"
}

cleanup_after_success() {
  # Everything here is regenerated on demand, so a successful release leaves no
  # build copies behind. `keep-size` is what the disk looks like afterwards.
  log "Cleaning up build leftovers"
  rm -rf "$PREVIOUS_BUILD_DIR" "$INCOMING_DIR" "$MEDUSA_DIR/admin"
  # Vite caches of the local build path; the pipeline build never uses them.
  rm -rf "$MEDUSA_DIR/cache" "$MEDUSA_DIR/client"
  df -h / | awk 'NR == 2 { printf "   disk: %s used of %s (%s)\n", $3, $2, $5 }'
}


# The upload comes first: it is already waiting in the pipe, and doing it before
# the long steps means a truncated archive aborts before anything is changed.
if [ "$PREBUILT" = 1 ]; then
  receive_build
fi

log "Deploying origin/$BRANCH into $APP_DIR"
git fetch --prune origin "$BRANCH"
git checkout -B "$BRANCH" "origin/$BRANCH" --quiet
git reset --hard "origin/$BRANCH" --quiet
git --no-pager log -1 --pretty="   %h %s"

if [ "$PREBUILT" = 1 ]; then
  verify_build_matches_head
fi

ensure_dependencies

# Validate and reload nginx before replacing the running backend. The site file
# is managed by certbot, so only update this separate compression include.
compression_conf="/etc/nginx/conf.d/maxx-admin-compression.conf"
compression_backup="$(mktemp)"
if [ -f "$compression_conf" ]; then
  cp "$compression_conf" "$compression_backup"
else
  : > "$compression_backup"
fi
install -m 644 "$APP_DIR/deploy/nginx/admin-compression.conf" "$compression_conf"
if ! nginx -t || ! systemctl reload nginx; then
  if [ -s "$compression_backup" ]; then
    install -m 644 "$compression_backup" "$compression_conf"
  else
    rm -f "$compression_conf"
  fi
  nginx -t && systemctl reload nginx || true
  rm -f "$compression_backup"
  die "nginx could not enable compression; the previous config was restored"
fi
rm -f "$compression_backup"

# The running build is moved aside before anything replaces it, so every failure
# from here on has something to fall back to.
rm -rf "$PREVIOUS_BUILD_DIR"
if [ -d "$BUILD_DIR" ]; then
  mv "$BUILD_DIR" "$PREVIOUS_BUILD_DIR"
fi

if [ "$PREBUILT" = 1 ]; then
  log "Installing the build from the pipeline"
  mv "$INCOMING_DIR/server" "$BUILD_DIR"
  rmdir "$INCOMING_DIR" 2>/dev/null || true
else
  log "Building the backend (a few minutes on this server)"
  if ! ( cd "$BACKEND_DIR" && NODE_ENV=production NODE_OPTIONS="--max-old-space-size=$BUILD_HEAP_MB" \
         "${LOW_PRIORITY[@]}" "$(medusa_bin)" build ); then
    restore_previous_build
    die "the backend build failed - the previous build is running again"
  fi
fi

prepare_runtime

log "Running database migrations"
if ! ( cd "$BACKEND_DIR" && NODE_ENV=production "${LOW_PRIORITY[@]}" "$(medusa_bin)" db:migrate ); then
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

cleanup_after_success
ensure_certificate

log "$APP_NAME deployed: $(git rev-parse --short HEAD) is live on port $APP_PORT"

