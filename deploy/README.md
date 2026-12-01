# Deployment

The backend runs on the VPS `8.219.125.0` (Debian 12) behind nginx, as the
systemd unit `maxx-backend`, and is reachable as `https://apimedusa.winterarc.asia`.

| Piece | Where |
| --- | --- |
| Repository checkout | `/srv/maxx/backend` |
| Environment file | `/srv/maxx/backend/apps/backend/.env` (mode 600, user `maxx`) |
| Build output that actually runs | `/srv/maxx/backend/apps/backend/.medusa/server` |
| Uploaded images (shared, survives deploys) | `/srv/maxx/static` |
| systemd unit | `/etc/systemd/system/maxx-backend.service` |
| nginx site | `/etc/nginx/sites-available/apimedusa.winterarc.asia.conf` |
| Node process | `127.0.0.1:9000` (not exposed publicly) |
| PostgreSQL | Docker container `postgres-local`, `127.0.0.1:5432` |

Nginx terminates TLS and proxies to Node; `/static/` is served straight from
disk.

## DNS records (Cloudflare)

Add these in the `winterarc.asia` zone. The record **must stay DNS-only (grey
cloud)**: certbot proves domain ownership over plain HTTP on port 80, and the
Medusa admin dashboard and the storefront talk to the API directly.

| Type | Name | Content | Proxy status | TTL |
| --- | --- | --- | --- | --- |
| A | `apimedusa` | `8.219.125.0` | DNS only | Auto |

Nothing else is needed - no `www`, no CNAME. Verify with `dig +short apimedusa.winterarc.asia`,
which has to answer `8.219.125.0`.

If you later want the orange cloud (Cloudflare proxy), set SSL/TLS mode to
**Full (strict)** so Cloudflare validates the origin certificate instead of
falling back to plain HTTP.

## Firewall

The Alibaba Cloud security group of this instance must allow inbound
**TCP 22, 80 and 443**. Everything else (9000, 5432) stays on loopback.

## One-time setup (already done)

```bash
scp deploy/setup-server.sh root@8.219.125.0:/root/
ssh root@8.219.125.0 'bash /root/setup-server.sh'
```

That script is idempotent and does, on a fresh machine: system packages, Node 22,
+2 GB swap, the `maxx` service user, the git checkout, the `.env` (generated
`JWT_SECRET` / `COOKIE_SECRET` / `OTP_HASH_SECRET`, `DATABASE_URL` placeholder),
the nginx site, the enabled systemd unit, a first build and the certificate
request.

## CD: every push to `main` deploys

`.github/workflows/deploy.yml` runs on each push to `main`: it installs
dependencies, builds the backend with the same `medusa build` the server runs,
then SSHes into the server and runs `/srv/maxx/backend/deploy/deploy.sh`. That
script pulls the branch, installs, builds, migrates, restarts the unit and waits
for `/health`; if any step fails it puts the previous build back and restarts it,
so a bad push cannot leave the store without an API.

The CI build is a pre-flight, not the release: it is the only check that is
faithful to production, because `medusa build` first generates `.medusa/types`
(git-ignored) - a plain `tsc --noEmit` on a fresh clone types every
`container.resolve()` as `unknown` and fails on code that builds fine.

### Repository secrets to add

`Settings -> Secrets and variables -> Actions -> New repository secret`:

| Secret | Value |
| --- | --- |
| `SSH_HOST` | `8.219.125.0` |
| `SSH_USER` | `root` |
| `SSH_PRIVATE_KEY` | the private key printed by the setup step (see below) |

Optional: `SSH_PORT` secret, `DEPLOY_PATH` repository variable.

The key in `SSH_PRIVATE_KEY` is restricted on the server to exactly one command:

```
restrict,command="bash /srv/maxx/backend/deploy/deploy.sh" ssh-ed25519 AAAA... github-actions-deploy
```

in `/root/.ssh/authorized_keys`. Anyone who steals it can start a deploy and
nothing else.

## Manual operations

```bash
ssh root@8.219.125.0

systemctl status maxx-backend          # is it up?
journalctl -u maxx-backend -f          # live log
journalctl -u maxx-backend -n 200      # last 200 lines
systemctl restart maxx-backend         # restart

bash /srv/maxx/backend/deploy/deploy.sh    # deploy the current main by hand
bash /srv/maxx/backend/deploy/enable-ssl.sh # (re)issue the certificate

nano /srv/maxx/backend/apps/backend/.env   # change configuration, then
systemctl restart maxx-backend

curl -s http://127.0.0.1:9000/health       # is the app answering?
```

## Surviving restarts

`systemctl enable maxx-backend` puts the unit in `multi-user.target`, so it comes
up on boot without anyone logging in, and `Restart=always` + `RestartSec=5`
brings it back after a crash. The unit is ordered `After=docker.service`
(`Wants=docker.service`) because PostgreSQL runs in Docker on this host, and
nginx is enabled as well. Nothing depends on an SSH session staying open.

## TLS and renewal

`deploy/enable-ssl.sh` runs `certbot --nginx -d apimedusa.winterarc.asia
--redirect --deploy-hook "systemctl reload nginx"` once DNS points here, and it is
called again from every deploy, so a pending certificate is issued automatically
as soon as the record is live.

Renewal is handled by the `certbot.timer` systemd timer installed with the
certbot package (twice a day; it renews anything inside 30 days of expiry):

```bash
systemctl list-timers certbot.timer
certbot certificates
certbot renew --dry-run        # proves renewal will work
```

Certbot also reloads nginx through the deploy hook, so a renewed certificate is
picked up without a restart.

## Configuration notes

Everything is read from `/srv/maxx/backend/apps/backend/.env`. After changing it,
`systemctl restart maxx-backend`.

- `DATABASE_URL` points at the `postgres` database of the `postgres-local`
  Docker container (`root` / its password). Medusa creates its own tables there;
  if the same PostgreSQL is later used for something else, switch to a dedicated
  database (`docker exec -it postgres-local createdb medusa`) and update this
  one value.
- `STORE_CORS` must list every origin the storefront runs on, otherwise the
  browser blocks the API calls. `ADMIN_CORS` / `AUTH_CORS` cover the dashboard.
- `MAXX_ADMIN_USER_IDS` is a comma-separated list of admin user IDs. With it
  empty, every `/admin/maxx/*` route answers `MAXX_STAFF_PERMISSION_DENIED` -
  even for an admin account. Copy the ID from `Settings -> Users` in the
  dashboard after creating the admin user.
- Phone login needs a real SMS provider: `OTP_PROVIDER=mock` is refused when
  `NODE_ENV=production`. Until the `TWILIO_*` values are filled in,
  `POST /store/maxx/auth/otp/send` answers `SMS_OTP_NOT_CONFIGURED`.
- Uploaded images live in `/srv/maxx/static` (the build's `static` folder is a
  symlink to it), so they survive a redeploy. They are served by nginx at
  `/static/...`.
- Email notifications are only enabled when both `SENDGRID_API_KEY` and
  `SENDGRID_FROM` are set.

## Sizing

The VPS has 1 GB of RAM, 2 vCPU and - after `setup-server.sh` - a 6 GB swap total
(the 2 GB `/swapfile` it came with plus a 4 GB `/swapfile-maxx`). The runtime is
comfortable; the build is the memory-hungry part, which is why:

- `deploy/deploy.sh` builds with `NODE_OPTIONS=--max-old-space-size=3072`
  (override with `BUILD_HEAP_MB`), because V8 sizes its default heap from the
  physical RAM and would otherwise abort with
  `Reached heap limit Allocation failed`;
- the systemd unit starts Node with `--max-old-space-size=640`, so a leak
  restarts this one process instead of starving PostgreSQL.

If `npm ci` or the build still gets killed (`dmesg | grep -i oom`), add more swap
the same way (`/swapfile-maxx`) or build in CI and copy the output over.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| 502 from nginx | `systemctl status maxx-backend`, `journalctl -u maxx-backend -n 100` |
| Deploy fails on the build | the previous build was restored automatically; the reason is in the workflow log or `journalctl` |
| `git` deploy fails with a dirty tree | `git -C /srv/maxx/backend status` - the deploy does `git reset --hard`, local edits are discarded on purpose |
| Certificate not issued | `dig +short apimedusa.winterarc.asia`, then `bash /srv/maxx/backend/deploy/enable-ssl.sh` |
| Database unreachable | `docker ps`, `docker exec -it postgres-local pg_isready` |
| Admin page loads but API calls fail | CORS values in `.env`, and `curl -I https://apimedusa.winterarc.asia/health` |
