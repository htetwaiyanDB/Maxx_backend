#!/usr/bin/env bash
#
# One-time bootstrap of the Maxx Medusa backend on a fresh Debian 12 VPS.
#
# Run it as root, either from the checkout or by copying the single file:
#
#   scp deploy/setup-server.sh root@8.219.125.0:/root/
#   ssh root@8.219.125.0 'bash /root/setup-server.sh'
#
# It installs Node 22, nginx, certbot and python3-certbot-nginx, tops the swap up,
# creates the `maxx` service user, clones the repository into /srv/maxx/backend,
# writes the production .env (generated secrets, placeholder database URL),
# installs the nginx site and the systemd unit (both enabled), builds and starts
# the backend, and requests the Let's Encrypt certificate once DNS points here.
#
# Re-running it is safe: an existing .env, database and certificate are kept.
#
# Environment:
#   DOMAIN             default apimedusa.winterarc.asia
#   REPO_URL           default https://github.com/htetwaiyanDB/Maxx_backend.git
#   BRANCH             default main
#   DEPLOY_ROOT        default /srv/maxx
#   APP_PORT           default 9000
#   DATABASE_URL       optional - when omitted the .env keeps a placeholder and
#                      deploy/deploy.sh refuses to run until it is filled in
#   CERTBOT_EMAIL      optional - without it certbot registers without an email

set -Eeuo pipefail

DOMAIN="${DOMAIN:-apimedusa.winterarc.asia}"
REPO_URL="${REPO_URL:-https://github.com/htetwaiyanDB/Maxx_backend.git}"
BRANCH="${BRANCH:-main}"
DEPLOY_ROOT="${DEPLOY_ROOT:-/srv/maxx}"
APP_DIR="$DEPLOY_ROOT/backend"
STATIC_DIR="$DEPLOY_ROOT/static"
APP_USER="${APP_USER:-maxx}"
APP_PORT="${APP_PORT:-9000}"
SERVICE="maxx-backend"
DATABASE_URL="${DATABASE_URL:-}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"

log() { printf "\n==> %s\n" "$*"; }
die() { printf "\n!! %s\n" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run this script as root"
[ -f /etc/debian_version ] || die "this script targets Debian/Ubuntu"

install_packages() {
  log "Installing system packages"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y --no-install-recommends \
    ca-certificates curl git gnupg nginx certbot python3-certbot-nginx openssl
}

install_node() {
  local major
  if command -v node >/dev/null 2>&1; then
    major="$(node -p "process.versions.node.split('.')[0]")"
    if [ "$major" -ge 22 ]; then
      log "Node $(node -v) is already installed"
      return
    fi
  fi

  log "Installing Node 22 from NodeSource"
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup.sh
  bash /tmp/nodesource_setup.sh
  apt-get install -y nodejs
  log "Node $(node -v), npm $(npm -v)"
}

ensure_swap() {
  # `medusa build` (TypeScript + the admin Vite build) needs more than the
  # 1 GB of RAM this class of VPS has, so make sure there is at least 4 GB of
  # RAM + swap before the first build.
  local swap_kb
  swap_kb="$(awk '/^SwapTotal/ {print $2}' /proc/meminfo)"
  if [ "$swap_kb" -ge 6291456 ]; then
    log "Swap: $((swap_kb / 1024)) MB, nothing to do"
    return
  fi

  log "Adding a 4 GB swap file for the build"
  if [ ! -f /swapfile-maxx ]; then
    fallocate -l 4G /swapfile-maxx \
      || dd if=/dev/zero of=/swapfile-maxx bs=1M count=4096 status=none
    chmod 600 /swapfile-maxx
    mkswap /swapfile-maxx >/dev/null
  fi
  swapon /swapfile-maxx 2>/dev/null || true
  grep -q '^/swapfile-maxx' /etc/fstab \
    || printf '/swapfile-maxx none swap sw 0 0\n' >> /etc/fstab
}

ensure_user() {
  if id -u "$APP_USER" >/dev/null 2>&1; then
    log "User $APP_USER already exists"
    return
  fi
  log "Creating the $APP_USER service user"
  useradd --system --create-home --home-dir "$DEPLOY_ROOT" \
    --shell /usr/sbin/nologin "$APP_USER"
}

fetch_repo() {
  mkdir -p "$DEPLOY_ROOT"
  if [ -d "$APP_DIR/.git" ]; then
    log "Updating the checkout in $APP_DIR"
    git -C "$APP_DIR" fetch --prune origin "$BRANCH"
    git -C "$APP_DIR" checkout -B "$BRANCH" "origin/$BRANCH" --quiet
    git -C "$APP_DIR" reset --hard "origin/$BRANCH" --quiet
  else
    log "Cloning $REPO_URL into $APP_DIR"
    git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
  fi
}

write_env() {
  local env_file="$APP_DIR/apps/backend/.env"
  if [ -f "$env_file" ]; then
    log "Keeping the existing $env_file"
    return
  fi

  log "Writing $env_file"
  sed \
    -e "s|__DOMAIN__|$DOMAIN|g" \
    -e "s|__DATABASE_URL__|${DATABASE_URL:-postgresql://__SET_ME__@127.0.0.1:5432/postgres}|g" \
    -e "s|__JWT_SECRET__|$(openssl rand -hex 32)|g" \
    -e "s|__COOKIE_SECRET__|$(openssl rand -hex 32)|g" \
    -e "s|__OTP_HASH_SECRET__|$(openssl rand -hex 32)|g" \
    "$APP_DIR/deploy/env.production.example" > "$env_file"
  chmod 600 "$env_file"
  chown "$APP_USER:$APP_USER" "$env_file"
}

install_nginx_site() {
  log "Installing the nginx site for $DOMAIN"
  mkdir -p /var/www/certbot
  install -m 644 "$APP_DIR/deploy/nginx/admin-compression.conf" \
    /etc/nginx/conf.d/maxx-admin-compression.conf
  sed \
    -e "s|__DOMAIN__|$DOMAIN|g" \
    -e "s|__APP_PORT__|$APP_PORT|g" \
    -e "s|__STATIC_DIR__|$STATIC_DIR|g" \
    "$APP_DIR/deploy/nginx/apimedusa.winterarc.asia.conf" \
    > "/etc/nginx/sites-available/$DOMAIN.conf"
  ln -sfn "/etc/nginx/sites-available/$DOMAIN.conf" "/etc/nginx/sites-enabled/$DOMAIN.conf"
  # The stock "default_server" would answer for the domain before the DNS record
  # is switched over.
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
  systemctl enable nginx >/dev/null 2>&1 || true
  systemctl reload nginx 2>/dev/null || systemctl restart nginx
}

install_service() {
  log "Installing the systemd unit"
  sed \
    -e "s|__APP_DIR__|$APP_DIR|g" \
    -e "s|__APP_USER__|$APP_USER|g" \
    -e "s|__APP_PORT__|$APP_PORT|g" \
    -e "s|__NPM__|$(command -v npm)|g" \
    "$APP_DIR/deploy/systemd/maxx-backend.service" \
    > "/etc/systemd/system/$SERVICE.service"
  systemctl daemon-reload
  # Enable (not just start): this is what brings the backend back after a
  # reboot, without anybody logging in.
  systemctl enable "$SERVICE"
}

install_housekeeping() {
  # journald grew to 2.8 GB on a 30 GB disk before this ceiling existed.
  log "Installing the journald ceiling"
  install -d -m 755 /etc/systemd/journald.conf.d
  install -m 644 "$APP_DIR/deploy/systemd/journald-maxx.conf" \
    /etc/systemd/journald.conf.d/maxx.conf
  systemctl restart systemd-journald 2>/dev/null || true

  # Weekly: vacuum the journal, drop build leftovers, cap the npm cache.
  log "Installing the weekly housekeeping timer"
  sed -e "s|__APP_DIR__|$APP_DIR|g" \
    "$APP_DIR/deploy/systemd/maxx-prune.service" \
    > /etc/systemd/system/maxx-prune.service
  install -m 644 "$APP_DIR/deploy/systemd/maxx-prune.timer" \
    /etc/systemd/system/maxx-prune.timer
  systemctl daemon-reload
  systemctl enable --now maxx-prune.timer
}

main() {
  install_packages
  install_node
  ensure_swap
  ensure_user
  fetch_repo

  chown "root:$APP_USER" "$DEPLOY_ROOT" 2>/dev/null || true
  # World-traversable so nginx (www-data) can read the uploaded images in
  # $STATIC_DIR; the secrets in the checkout's .env stay mode 600.
  chmod 755 "$DEPLOY_ROOT"
  # The medusa CLI keeps its own state in $HOME/.config/medusa (configstore), so
  # the service user needs a writable .config below its home.
  install -d -o "$APP_USER" -g "$APP_USER" -m 755 "$DEPLOY_ROOT/.config"
  mkdir -p "$STATIC_DIR"
  chown -R "$APP_USER:$APP_USER" "$STATIC_DIR"

  write_env
  install_nginx_site
  install_service
  install_housekeeping

  if grep -q '__SET_ME__' "$APP_DIR/apps/backend/.env"; then
    log "DATABASE_URL is still a placeholder - edit $APP_DIR/apps/backend/.env"
    log "and then run: bash $APP_DIR/deploy/deploy.sh"
  else
    bash "$APP_DIR/deploy/deploy.sh"
  fi

  if [ -z "$CERTBOT_EMAIL" ]; then
    log "No CERTBOT_EMAIL given: the certificate is registered without an email"
  fi
  DOMAIN="$DOMAIN" CERTBOT_EMAIL="$CERTBOT_EMAIL" \
    bash "$APP_DIR/deploy/enable-ssl.sh" || true

  log "Done"
  cat <<EOF

  Backend:   http://127.0.0.1:$APP_PORT (behind nginx as https://$DOMAIN)
  Unit:      systemctl status $SERVICE   /   journalctl -u $SERVICE -f
  Env file:  $APP_DIR/apps/backend/.env
  Redeploy:  bash $APP_DIR/deploy/deploy.sh
  TLS:       bash $APP_DIR/deploy/enable-ssl.sh

EOF
}

main "$@"
