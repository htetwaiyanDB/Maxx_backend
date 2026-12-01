#!/usr/bin/env bash
#
# Issue (or renew) the Let's Encrypt certificate for the API domain with
# certbot and leave automatic renewal in place.
#
#   bash /srv/maxx/backend/deploy/enable-ssl.sh
#
# Idempotent and safe to run on every deploy: it exits early when the
# certificate exists and the DNS record is not pointing at this server yet.
# Renwal itself is handled by the `certbot.timer` systemd timer that the
# certbot package installs (twice a day, renewing anything within 30 days of
# expiry) plus the `--deploy-hook` below, which reloads nginx.

set -Eeuo pipefail

APP_DIR="${APP_DIR:-/srv/maxx/backend}"
DOMAIN="${DOMAIN:-apimedusa.winterarc.asia}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"

log() { printf "\n==> %s\n" "$*"; }

[ "$(id -u)" -eq 0 ] || { echo "!! run this script as root" >&2; exit 1; }
command -v certbot >/dev/null || { echo "!! certbot is not installed" >&2; exit 1; }

if [ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  log "Certificate for $DOMAIN already exists, nothing to issue"
  systemctl list-timers certbot.timer --no-pager | sed -n 2p || true
  exit 0
fi

server_ip="$(curl -fsS -m 10 https://api.ipify.org || true)"
domain_ip="$(getent hosts "$DOMAIN" | awk '{print $1}' | head -1 || true)"

if [ -z "$domain_ip" ]; then
  log "SKIP: $DOMAIN does not resolve yet. Add the Cloudflare DNS record"
  log "      (A apimedusa -> ${server_ip:-<this server>}, proxy OFF), then re-run this script"
  exit 0
fi

if [ -n "$server_ip" ] && [ "$domain_ip" != "$server_ip" ]; then
  log "SKIP: $DOMAIN points at $domain_ip, but this server is $server_ip"
  exit 0
fi

email_args=(--register-unsafely-without-email)
if [ -n "$CERTBOT_EMAIL" ]; then
  email_args=(--email "$CERTBOT_EMAIL")
fi

log "Requesting a certificate for $DOMAIN"
certbot --nginx \
  -d "$DOMAIN" \
  --non-interactive \
  --agree-tos \
  --redirect \
  --deploy-hook "systemctl reload nginx" \
  "${email_args[@]}"

systemctl enable --now certbot.timer >/dev/null 2>&1 || true

log "Certificate installed; renewal timer:"
systemctl list-timers certbot.timer --no-pager | sed -n 2p || true
