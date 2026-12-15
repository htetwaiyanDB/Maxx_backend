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

The current 1 GB VPS runs one `WORKER_MODE=shared` process. For a larger host,
run separate server and worker processes against the same PostgreSQL and Redis
instances: set `WORKER_MODE=server` on the API service and `WORKER_MODE=worker`
plus `ADMIN_DISABLED=true` on the worker. Set `REDIS_URL` on both before splitting;
checkout locks, workflows and events then use Redis across processes. Keep the
sum of their `DB_POOL_MAX` values within PostgreSQL's connection budget. The
deployment runs `medusa build`, `medusa db:migrate`, then restarts the service;
do not run migrations separately in each process.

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

`.github/workflows/deploy.yml` runs on each push to `main`:

1. **on the runner** - install, `medusa build` (the exact command production uses,
   with assertions that the build output really exists);
2. **over SSH** - the built `.medusa/server` is piped to the server as a ~4 MB
   tar and `/srv/maxx/backend/deploy/deploy.sh --prebuilt` unpacks it, runs the
   migrations, restarts the unit and waits for `/health`.

So the VPS never compiles anything: a release costs it a git fetch, 13 MB of
unpacking, the migrations and a restart, about a minute. A red X in Actions means
the commit was stopped before it could touch the server at all.

The CI build is the only faithful pre-flight: `medusa build` generates
`.medusa/types` (git-ignored) first, so a plain `tsc --noEmit` on a fresh clone
types every `container.resolve()` as `unknown` and fails on code that builds fine.

Failures roll back: if the build, `db:migrate` or the `/health` check fails, the
previous build is restored and restarted before the script exits non-zero.

The release script itself is a file in the checkout, and the pipeline starts the
server's copy of it. A copy that gives up *before* refreshing that checkout would
give up again, identically, on every later push - so a check about a missing value
could block the very commit that relaxed it. `deploy.sh` therefore fetches
`origin/main` and re-executes the refreshed copy once (`MAXX_DEPLOY_SELF_SYNC=0`
stops the second pass) before it validates anything. If a checkout is ever stuck
that way, this is the one-time fix, run as root on the server:

```bash
cd /srv/maxx/backend && git fetch origin main && git reset --hard origin/main
```

Then push again - or run the workflow by hand from the Actions tab.

### Repository secrets

`Settings -> Secrets and variables -> Actions -> New repository secret`:

| Secret | Value |
| --- | --- |
| `SSH_HOST` | `8.219.125.0` |
| `SSH_USER` | `root` |
| `SSH_PRIVATE_KEY` | the private key printed by the setup step |

Optional: `SSH_PORT` secret, `DEPLOY_PATH` repository variable.

The key is restricted on the server to exactly one command:

```
restrict,command="bash /srv/maxx/backend/deploy/deploy.sh --prebuilt" ssh-ed25519 AAAA... github-actions-deploy
```

Anyone who steals it can start a release and nothing else. Note that it is a
*prebuilt* release: a manual full build uses a plain login, which is what root's
own access is for.

## First-run data (seeding)

The migrations create the schema and Medusa's baseline store data (store, sales
channel, publishable key, Europe region, shipping options). Two scripts add the
Myanmar side and the catalog, and both are idempotent - safe to re-run:

```bash
ssh root@8.219.125.0
cd /srv/maxx/backend/apps/backend

# 1. the region has to exist before the MMK script can price shipping against it
#    (Admin -> Settings -> Regions -> Create, currency MMK, country Myanmar,
#    or POST /admin/regions)
# 2. MMK country + Myanmar service zone + MMK shipping prices
NODE_ENV=development npx medusa exec ./src/scripts/seed-mmk-checkout.ts
# 3. the motorcycle parts catalog
NODE_ENV=development npx medusa exec ./src/scripts/seed-motorcycle-parts.ts
```

`NODE_ENV=development` is what lets the CLI load the TypeScript scripts; the
database connection still comes from `.env`.

`./src/scripts/seed-demo-products.ts` is test data only (50 placeholder products
for pagination) - do not run it on the live store.

### What the storefront needs from the catalog

Two things decide whether a product looks alive on the storefront, and both come
from the backend, not the storefront code:

- **Photos.** The product card renders `thumbnail`/`images` exactly as the store
  API returns them, so a product without either shows the "no image"
  placeholder. `seed-motorcycle-parts.ts` attaches the photos shipped under
  `apps/backend/static` while it creates the catalog, and the migration script
  `src/migration-scripts/demo-product-media.ts` attaches the same photos to demo
  products that were seeded before that. Photos the shop uploads itself are never
  replaced. Categories without a photo still need one: Admin -> Products ->
  <product> -> Media.
- **Stock.** `GET /store/products` reports `variants.inventory_quantity` for the
  sales channel of the publishable key, summed over the stock locations linked to
  that channel. A location that is not linked, or a variant without an inventory
  level, reads as 0 and the storefront paints the product as sold out.
  `src/migration-scripts/sales-channel-stock.ts` links every stock location to
  every sales channel, and gives demo variants without any level the demo
  starting quantity (20). Real products are never restocked - their stock is set
  in Admin -> Inventory.
- **One warehouse.** The starter seed books every level on the "European
  Warehouse" it creates, so the shop's real location sat empty while the admin
  Inventory page showed stock in Europe. `src/migration-scripts/move-stock-to-active-location.ts`
  hands every other location's available units to the location named by
  `MAXX_ACTIVE_STOCK_LOCATION` (default "Yangon", or `MAXX_STOCK_LOCATION_ID`
  when that is set) and deletes the emptied levels. Reservations and incoming
  deliveries stay on the level they belong to, so nothing is oversold.

These migration scripts run once, on the next `medusa db:migrate` (the deploy
does this), and report what they changed in the deploy log.

Admin users are created with:

```bash
cd /srv/maxx/backend/apps/backend && npx medusa user -e admin@winterarc.asia -p 'the-password'
```

Medusa logs in with an email, so "username" means the email. Any authenticated
Medusa admin user, including one created through an invite, can use the MaxX
admin routes without adding an ID to the server environment.

## Manual operations

```bash
ssh root@8.219.125.0

systemctl status maxx-backend          # is it up?
journalctl -u maxx-backend -f          # live log
journalctl -u maxx-backend -n 200      # last 200 lines
systemctl restart maxx-backend         # restart

bash /srv/maxx/backend/deploy/deploy.sh    # deploy the current main by hand
bash /srv/maxx/backend/deploy/deploy.sh --prebuilt < build.tar.gz  # release an artifact
bash /srv/maxx/backend/deploy/enable-ssl.sh # (re)issue the certificate
bash /srv/maxx/backend/deploy/prune.sh      # housekeeping on demand

nano /srv/maxx/backend/apps/backend/.env   # change configuration, then
systemctl restart maxx-backend

# Move warehouse stock onto the shop's own location (dry run first). The deploy
# already ran this once; re-run it after adding or renaming a warehouse.
cd /srv/maxx/backend/apps/backend
npx medusa exec ./src/scripts/move-stock-to-active-location.ts -- --dry-run
npx medusa exec ./src/scripts/move-stock-to-active-location.ts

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
- Phone login needs a real SMS provider: `OTP_PROVIDER=mock` is refused when
  `NODE_ENV=production`. Use `OTP_PROVIDER=smspoh-verify` with
  `SMSPOH_API_KEY`, `SMSPOH_API_SECRET`, and `SMSPOH_SENDER_ID`. The old
  `OTP_PROVIDER=twilio` example is unsupported; if it is still in the server's
  existing `.env`, change that value there. Until the SMSPoh credentials are
  filled in, `POST /store/maxx/auth/otp/send` answers `SMS_OTP_NOT_CONFIGURED`.
- Uploaded images live in `/srv/maxx/static` (the build's `static` folder is a
  symlink to it), so they survive a redeploy. They are served by nginx at
  `/static/...`.
- `BACKEND_URL` must be the public origin (`https://apimedusa.winterarc.asia`).
  Every upload and product export gets its absolute URL from it, and the
  dashboard links to that URL unchanged. The file provider's own default is
  `http://localhost:9000`, so a missing value makes every download and image
  point at the visitor's own machine. When it is unset (a `.env` generated before
  the variable existed), the origin in `ADMIN_CORS` is used instead - it is the
  address the dashboard is served from - so list the public host there too.
  `deploy.sh` refuses to release a build when neither value names a public
  origin.
- Links already stored with `http://localhost:...` (product exports sitting in
  the admin notification feed) are repointed at the public origin by
  `src/migration-scripts/static-file-urls.ts`, which runs as part of
  `db:migrate` on every deploy. It only rewrites the origin, so uploaded files
  keep their keys, and it is a no-op once nothing points at loopback.
- Email notifications are only enabled when both `SENDGRID_API_KEY` and
  `SENDGRID_FROM` are set.

## Keeping it small

The VPS has 1 GB of RAM, 2 vCPU and a 6 GB swap total (its own 2 GB `/swapfile`
plus the 4 GB `/swapfile-maxx` that `setup-server.sh` adds). Nothing here needs
that much: the design goal is that a release costs the machine about a minute of
light work.

| Cost | Before | Now |
| --- | --- | --- |
| Compile | `tsc` + admin bundle on the VPS, 3-5 min and ~1.5 GB of swap churn | done on the GitHub runner, the VPS unpacks 13 MB |
| Dependencies | `npm ci` (900 MB rewritten) on every push | skipped unless `package-lock.json` changed (hash in `.medusa/package-lock.sha`) |
| Priority | full speed, competing with the store and PostgreSQL | `nice -n 19 ionice -c 3` for anything that still runs locally |
| Leftovers | rollback copy + Vite caches kept forever | removed after a successful release |

On top of that, `deploy/prune.sh` runs weekly from `maxx-prune.timer` (lowest
priority, `Persistent=true`) and keeps the disk from filling up:

- `journalctl --vacuum-size=200M`, plus a **200 MB ceiling** in
  `/etc/systemd/journald.conf.d/maxx.conf` (the journal had reached 2.8 GB);
- deletes `server.previous`, an interrupted `.incoming`, and the Vite caches;
- `apt-get clean`;
- clears the npm cache once it passes 400 MB;
- `git gc --auto`.

```bash
bash /srv/maxx/backend/deploy/prune.sh       # run it by hand any time
systemctl list-timers maxx-prune.timer
journalctl -u maxx-prune.service -n 50
```

Migrations still run locally at idle priority, and the systemd unit caps Node at
`--max-old-space-size=640` so a leak restarts one process instead of starving
PostgreSQL. The manual (non-CI) deploy path still compiles on the box with
`BUILD_HEAP_MB=2048`: V8 sizes its default heap from the physical RAM and aborts
mid-build without it (`Reached heap limit Allocation failed`).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| 502 from nginx | `systemctl status maxx-backend`, `journalctl -u maxx-backend -n 100` |
| Deploy fails on the build | the previous build was restored automatically; the reason is in the workflow log or `journalctl` |
| Deploy stops with `!! no public origin for file URLs in .../apps/backend/.env` | that `.env` predates `BACKEND_URL` and its CORS lists name no public host. Add `BACKEND_URL=https://apimedusa.winterarc.asia` (keep the file mode 600) or list the host in `ADMIN_CORS`, then redeploy. |
| Deploy stops with `tar: -: Wrote only 8192 of 10240 bytes` / `tar: Error is not recoverable: exiting now` | the server refused the release before reading the archive, so the pipeline was writing into a closed pipe. The cause is the last `!!` line above it, and nothing was changed on the server. |
| Deploy keeps failing with the same message after the fix was pushed | the server's checkout is behind and its copy of `deploy.sh` gives up before the `git fetch` that would update it. Two ways out: set the value the guard wants (works with every script version, and the release then refreshes the checkout itself), or `cd /srv/maxx/backend && git fetch origin main && git reset --hard origin/main`, then redeploy. `deploy.sh` now self-syncs, so this only affects a checkout older than that change. Read the wording of the `!!` line: the current copy says `no public origin for file URLs`, the old one says `BACKEND_URL in ... must be this backend's public origin`. |
| `git` deploy fails with a dirty tree | `git -C /srv/maxx/backend status` - the deploy does `git reset --hard`, local edits are discarded on purpose |
| Certificate not issued | `dig +short apimedusa.winterarc.asia`, then `bash /srv/maxx/backend/deploy/enable-ssl.sh` |
| Database unreachable | `docker ps`, `docker exec -it postgres-local pg_isready` |
| Admin page loads but API calls fail | CORS values in `.env`, and `curl -I https://apimedusa.winterarc.asia/health` |
| Export download does nothing, or opens `localhost:9000` | `grep -E '^(BACKEND_URL|ADMIN_CORS)=' apps/backend/.env` - the file link is baked from that origin at export time. Fix the value, redeploy (the migration repoints links already in the feed), then export again. |
| Storefront shows every product as "out of stock" | store API `variants.inventory_quantity` is what the sales channel can sell, not what the warehouse holds. Check the deploy log for `Linked N stock location/sales channel pair(s)` and `Stocked N demo variant(s)`, then set stock in Admin -> Inventory (and link the location under Sales Channel -> Locations if a new warehouse was added). |
| Admin -> Inventory shows the stock under "European Warehouse" instead of the shop's own location | the starter seed booked every level there. The deploy log says `Moved N unit(s) of M inventory item(s) to "<location>" and emptied N other location(s).`; when the shop's location is not named "Yangon", set `MAXX_ACTIVE_STOCK_LOCATION` (or `MAXX_STOCK_LOCATION_ID`) in `apps/backend/.env`, or name the target on the command: `npx medusa exec ./src/scripts/move-stock-to-active-location.ts -- --to=<location id or name>`. |
| Storefront shows no product photo | `curl -s -H "x-publishable-api-key: <pk>" 'https://apimedusa.winterarc.asia/store/products?limit=1&fields=*images'` - an empty `images`/`thumbnail` means the product has no photo. Upload it in Admin -> Products -> Media (the URL is baked from `BACKEND_URL`, so it loads from any browser), or check the deploy log for `Attached photos to N demo product(s)`. |
