# MaxX domain module

## Motorcycle product finder

The newer storefront finder is `GET /store/product-finder?brand=Suzuki&model=Suzuki%20125%20-%202010&q=chain&limit=20&offset=0`. It returns `{ exactMatches, relatedProducts, count, relatedCount }`. Brand and model accept a display name or ID and are matched after trimming and case folding. `q` searches product title, handle, and variant SKU. `region_id` is optional for calculated variant prices; send the storefront's active Medusa region ID when showing prices. The endpoint requires a publishable key with a sales channel. Only published products in that channel are shown. `GET /store/product-finder/options` lists brands and their models that have fitments on published products.

Staff can create multiple product/brand/model assignments by calling `POST /admin/maxx/compatibilities` once for each combination with `{ "product_id": "prod_...", "brand_id": "...", "model_id": "..." }`. To mark a product universal, call `POST /admin/maxx/compatibilities/universal` with `{ "product_id": "prod_...", "is_universal": true }`; `false` removes the universal flag. Both Admin routes require an authorized staff session or bearer token. Universal products appear in related results when fewer than four exact products match.

The storefront can call `GET /store/maxx/brands`, then `GET /store/maxx/motorcycle-models?brand_id=<id>`, then `GET /store/maxx/products-by-motorcycle?brand_id=<id>&model_id=<id>` with its publishable API key. The final response contains `products` and `count`. Each product includes `id`, `title`, `handle`, `thumbnail`, `description`, and `is_guaranteed`. Only published products with an explicit compatibility mapping are returned. A mapping with no `model_id` applies to the whole brand; a mapping with a `model_id` applies only to that model. To associate a product, staff call `POST /admin/maxx/compatibilities` with `product_id`, `brand_id`, and optionally `model_id`, after creating the product and brand/model records. Prices and stock should be read from Medusa's store product endpoint for the returned IDs.

This backend module provides the initial persistence and domain primitives for motorcycle compatibility, Burmese/English product attributes, quantity pricing, vouchers, OTP challenges, MaxX checkout snapshots, and audit events.

## Setup

From `apps/backend`, generate and apply the module migration using the repository's npm package manager:

```sh
npm exec medusa db:generate -- maxx
npm exec medusa db:migrate
```

The migration has already been generated in `src/modules/maxx/migrations`. Run `npm exec medusa db:migrate` from this app to create the tables locally.

Set `OTP_PROVIDER` to choose how the one-time code is delivered:

- `mock` (default) - no external call is made. `OtpService` generates a 6-digit code, stores only its HMAC-SHA256 hash, and `MockSmsProvider` writes `[MOCK OTP] Phone: +959... | OTP: 123456 | Purpose: login | Expires at: ...` to the backend log. Nothing is charged and no SMS is sent. Mock mode is refused when `NODE_ENV=production`, so a deployed backend cannot fall back to logging codes.
- `smspoh` - sends a real SMS through the [SMSPoh v3 REST API](https://smspoh.com/developers/restful-sms-api-specification). Set `SMSPOH_API_KEY`, `SMSPOH_API_SECRET` and `SMSPOH_SENDER_ID` (plus optional `SMSPOH_BASE_URL`). The number is posted as `959...`, the message carries the code, and the account's sender id is case-sensitive: a rejected credential answers `SMS_OTP_NOT_CONFIGURED`, an unusable number answers `OTP_INVALID_PHONE_NUMBER`, and an empty SMS balance answers `OTP_PROVIDER_ERROR`. The sender id must be approved on the account - Free/unverified accounts only get the demo ids (`SMSPohTest`, `SMSPoh Demo`), for which SMSPoh replaces the body with `This is a test message from SMSPoh`, and any other id is refused inside an HTTP 200 as `{ "messages": [ { "status": false, "message": "Invalid Sender ID" } ] }` (reported as `SMS_OTP_NOT_CONFIGURED`, never as a delivered SMS).
- `smspoh-verify` - the [SMSPoh Verify (OTP) API](https://smspoh.com/developers/verify-api): SMSPoh generates the digits, sends them, and checks them. The challenge keeps only the gateway `requestId` (`metadata.provider_request_id`), `code_hash` stays null, and verification is a `POST /api/otp/verify` round trip. This is the only mode that delivers a usable code while the SMSPoh account is still Free/unverified, where the send API replaces the body with `This is a test message from SMSPoh`; in exchange SMSPoh owns the code and fixes the text (`Your Test OTP is 123456` plus the demo footer), so `template` and `SMSPOH_BRAND` are ignored on the demo plan. Errors: a wrong code answers `OTP_INVALID_CODE` and counts an attempt, a stale request id answers `OTP_EXPIRED`, a rejected credential `SMS_OTP_NOT_CONFIGURED`, an outage `OTP_PROVIDER_UNAVAILABLE`.


With `mock` and `smspoh` every delivered code is also printed to the backend terminal as `[OTP] Phone: ... | OTP: ... | Purpose: ... | Expires at: ...` so the flow can be finished locally while a real SMS is still sent. This terminal echo is controlled by `OTP_CONSOLE_ECHO` (default on outside production) and is always disabled when `NODE_ENV=production`. The `mock` provider keeps its distinct `[MOCK OTP]` line. `smspoh-verify` cannot echo anything: the gateway generates the digits, so its `[OTP]` line reports the gateway request id instead of a code. Both lines are logged at the `info` level, which the default `LOG_LEVEL=http` includes; if you set `LOG_LEVEL` to `warn` or `error` the code will not be printed.

The code is generated and verified by this backend, never by the SMS provider, so swapping SMSPoh for another gateway means adding one `SmsProvider` implementation and registering it in `src/modules/maxx/otp/providers/index.ts`. `smspoh-verify` is the exception: SMSPoh generates the code, so `code_hash` stays null and `metadata.provider_request_id` holds the gateway id used to check it. For the other two providers `code_hash` is an HMAC keyed with `OTP_HASH_SECRET` (falling back to `JWT_SECRET`) over `phone:purpose:code`, so a leaked hash cannot be brute-forced or replayed for another number or purpose.

## Domain notes

- Product and variant IDs are stored as references; they remain owned by Medusa's Product Module.
- `ProductCompatibility.is_guaranteed` defaults to false. A part without a matching compatibility record should be presented as unverified.
- Quantity tiers use MMK and choose the matching tier with the greatest `min_qty`.
- `voucherDiscount` validates active/date/minimum-order and discount shape. Usage counts, per-customer limits, and eligible product/category checks must be enforced transactionally by the checkout workflow before applying the result.
- `MaxxOrder.items_snapshot` is intended to hold immutable checkout-time item details. Payment and delivery transitions should be performed by authenticated staff routes and written to `MaxxAuditEvent`.
- SMS OTP is handled by the `send-phone-otp` and `verify-phone-otp` workflows on top of `OtpService` (`src/modules/maxx/otp`): the phone number is normalised, sends are throttled per number and purpose (60 second cooldown, 5 per hour), older unused codes are superseded, the code is stored as a hash and handed to the configured `SmsProvider`, the verified challenge is marked used, and the customer session is issued by `issue-phone-customer-session`. The API never returns the plain code; in mock mode it only appears in the backend log. A verified `login` or `account_recovery` challenge returns a customer JWT (the `phoneotp` auth identity provider handle labels the verified number) so the storefront can call authenticated store routes with `Authorization: Bearer <token>`. A `guest_order` challenge only proves the number and returns no token. Passing `cart_id` hands a guest cart to the signed-in customer through `merge-guest-cart`, which also keeps a guest email that a phone-only customer would otherwise lose. There is no email OTP path and no wishlist model yet.
- `OtpChallenge` rows carry `attempts`/`max_attempts` (5), `expires_at` (10 minutes), `verified_at` and `is_used`. A wrong code increments `attempts`; a used, superseded, expired or exhausted challenge is refused before the hash comparison.

## API and Swagger

Start the backend with `npm run backend:dev` from the repository root. After the database migration, open `http://localhost:9000/docs/maxx`. Swagger UI loads the OpenAPI document from `/docs/maxx/openapi`. Documentation routes are outside `/store`, so the docs page and spec do not require a publishable key.

In Swagger UI, click **Authorize** and enter a Medusa publishable API key. Create or copy one from the Medusa Admin dashboard under **Settings → Publishable API keys**. Then use **Try it out** for each endpoint:

| Method | Path | Query / body | Purpose |
| --- | --- | --- | --- |
| GET | `/store/maxx/brands` | — | List active motorcycle brands |
| GET | `/store/maxx/compatibility` | `model_id` or `brand_id` | Find explicitly mapped compatible products |
| GET | `/store/maxx/pricing` | `variant_id`, `quantity` | Find the applicable quantity tier; `unit_price_mmk` is `null` when no tier applies |
| POST | `/store/maxx/auth/otp/send` | `phone`, optional `purpose`, `device_id` | Generate a 6-digit code, store its hash and ask the configured provider to deliver it. Never returns the code |
| POST | `/store/maxx/auth/otp/verify` | `challenge_id`, `phone`, `code`, optional `purpose`, `email`, `cart_id` | Verify the code, hand over the guest cart and return the customer token |

PowerShell examples (replace the key and IDs with values from your environment):

```powershell
$base = "http://localhost:9000"
$headers = @{ "x-publishable-api-key" = "pk_replace_me" }
Invoke-RestMethod -Headers $headers -Uri "$base/store/maxx/brands"
Invoke-RestMethod -Headers $headers -Uri "$base/store/maxx/compatibility?model_id=model_replace_me"
Invoke-RestMethod -Headers $headers -Uri "$base/store/maxx/pricing?variant_id=variant_replace_me&quantity=5"
Invoke-RestMethod -Method Post -Headers $headers -ContentType "application/json" -Uri "$base/store/maxx/auth/otp/send" -Body (@{ phone = "+959123456789"; purpose = "login" } | ConvertTo-Json)
$verified = Invoke-RestMethod -Method Post -Headers $headers -ContentType "application/json" -Uri "$base/store/maxx/auth/otp/verify" -Body (@{ challenge_id = "challenge_replace_me"; phone = "+959123456789"; code = "123456" } | ConvertTo-Json)
Invoke-RestMethod -Headers @{ "x-publishable-api-key" = "pk_replace_me"; "Authorization" = "Bearer $($verified.token)" } -Uri "$base/store/customers/me"
```

The docs and OpenAPI endpoints themselves do not require a publishable key. Store API calls do. If the backend is running on another host or port, replace `http://localhost:9000` with its URL.

### Calling the OTP endpoints from the storefront

The storefront helper `maxx-motocycle-frontend/src/lib/maxx-api.ts` wraps exactly these two calls, so the browser code is:

```ts
const headers = { "content-type": "application/json", "x-publishable-api-key": publishableKey }

// 1) Send the code. `phone` may be a local number ("09 123 456 789") or E.164;
//    the storefront helper normalises Myanmar digits before sending.
const sent = await fetch(`${backendUrl}/store/maxx/auth/otp/send`, {
  method: "POST",
  headers,
  body: JSON.stringify({ phone: "+959123456789", purpose: "login" }),
}).then((response) => response.json())

// 2) Verify it. `cart_id` and `email` are optional.
const verified = await fetch(`${backendUrl}/store/maxx/auth/otp/verify`, {
  method: "POST",
  headers,
  body: JSON.stringify({ challenge_id: sent.challenge.id, phone: "+959123456789", code: "123456", cart_id: medusaCartId }),
}).then((response) => response.json())

// 3) Use the customer session on authenticated store routes.
const me = await fetch(`${backendUrl}/store/customers/me`, {
  headers: { ...headers, authorization: `Bearer ${verified.token}` },
}).then((response) => response.json())
```

`verified.token` is a customer JWT signed with the backend `JWT_SECRET`, so it works anywhere a Medusa customer token does (`GET /store/customers/me`, carts, orders, after-sales). Store it in memory or `localStorage` and send it as `Authorization: Bearer <token>`. Errors answer with `{ "code": "OTP_...", "message": "..." }`, which the storefront maps to Burmese and English copy.

With `OTP_PROVIDER=mock` the `code` to submit is printed by the backend that served the request, framed by `=` rules so it is easy to spot among Medusa's job and boot output:

```text
info:    ===================================================================================================================
info:    [MOCK OTP] Phone: +959123456789 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z
info:    ===================================================================================================================
```

With a real provider (`OTP_PROVIDER=smspoh`) the same code is echoed as an `[OTP]` block outside production, so it can be copied from the terminal without reading the SMS. `OTP_PROVIDER=smspoh-verify` prints the gateway request id instead of a code, because SMSPoh keeps the digits:

```text
info:    ==========================================================================================================
info:    [OTP] Phone: +959123456789 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z
info:    ==========================================================================================================
```
With `OTP_PROVIDER=smspoh-verify` there is no code to copy - the phone is the only place it exists - and the line proves the gateway took the request:

```text
info:    ======================================================================================================================
info:    [OTP] Phone: +959123456789 | Provider: smspoh-verify (code generated by the gateway) | Request: 5954182 | Purpose: login | Expires at: 2026-12-01T15:45:10.000Z
info:    ======================================================================================================================
```



Copy it from the terminal running `npm run backend:dev` into the verify call. It is never returned by the API, so browser tests read it from the server log just like a real SMS would be read from the phone.

Every code is also mirrored to a gitignored dev file so it stays readable after the terminal has scrolled. Print the newest one from the repo root:

```bash
npm run otp:last     # print the last code with phone, purpose and time left
npm run otp:watch    # wait and print each new code as it is sent
```

Both work from `apps/backend` too, never boot Medusa or touch the database, and accept `--raw` (print the stored line unchanged) and `--file <path>`. The file lives at `apps/backend/.otp/last-code.txt`; set `OTP_ECHO_FILE` to write it elsewhere. If the backend output is redirected to a log file, grep it for `MOCK OTP` or `OTP]`.

To tag dashboard products with bike fitment, create the product first in **Products → Create**. The core Product Module persists it; no custom migration is needed for product rows. Then use Swagger with an Admin bearer token to add a motorcycle brand (`POST /admin/maxx/motorcycle-brands`), model (`POST /admin/maxx/motorcycle-models`), and compatibility mapping (`POST /admin/maxx/compatibilities`) with the new Medusa `product_id`. These custom routes use the existing MaxX tables from the migrations above. Apply pending migrations before calling them. The signed-in Admin user's ID must also be included in `MAXX_ADMIN_USER_IDS` in the backend environment.

## Phase 2 operations

The operational routes are documented in the same Swagger page. Store order routes require a logged-in customer bearer token. Admin routes require an Admin user bearer token **and** the user's ID in the matching server-side allowlist (`MAXX_ORDER_STAFF_IDS`, `MAXX_PAYMENT_STAFF_IDS`, `MAXX_DELIVERY_STAFF_IDS`, or `MAXX_ADMIN_USER_IDS`). Enter the raw token in Swagger's **Authorize** dialog; Swagger adds the `Bearer` prefix. These allowlists fail closed when empty.

Implemented routes include:

- Store: `POST /store/maxx/auth/otp/send` and `POST /store/maxx/auth/otp/verify` (SMS one-time codes that also sign the customer in and merge their guest cart; there is no email OTP route), `GET /store/orders/:order_id/viber-handoff`, `POST /store/orders/:order_id/cancel`, and `POST /store/orders/:order_id/after-sales`.
- Admin order actions: `POST /admin/maxx/orders/:id/confirm-details`, `/payment-proof`, `/verify-payment`, `/fulfillment-stage`, `/dispatch`, `/delivery-status`, `/cancel`, and `/resolve-refund`; `GET /admin/maxx/orders/:id/packing-slip-data`.
- Admin order list: `GET /admin/maxx/orders` — paginated (`limit`, default 20, max 100; `offset`), filtered by `order_status`, `payment_status`, `delivery_status` (comma separated), `from`/`to` (created-at range, date-only upper bounds include the whole day), `q` (substring of the order number, phone number or customer name) and `sort=newest|oldest`; answers `{ orders, count, limit, offset }` or `400` with the invalid filter's code.
- Admin after-sales/reporting: `POST /admin/maxx/after-sales/:id/resolve`, `GET /admin/maxx/reports`, and `GET /admin/maxx/reports/orders-csv` (accepts the same filters as the list, so the file matches the screen).

The order mutation workflow writes before/after audit snapshots and compensates the order update if audit creation fails. Payment evidence never marks an order paid. The code does **not** yet create checkout orders or Medusa inventory reservations, so the expiry job can expire MaxX orders but cannot release stock reserved by a checkout. Reorder/cart restoration, variant price and stock revalidation for line adjustments, inventory movement/low-stock reporting, full XLSX exports, and an actual refund provider are also still to be integrated. The notification subscriber posts lifecycle events to `MAXX_NOTIFICATION_WEBHOOK_URL`; the receiving service must perform the actual Burmese/English message templating and Viber/SMS delivery.

After adding or changing MaxX models, generate a migration and apply it to the configured database:

```sh
npm exec medusa db:generate -- maxx
npm exec medusa db:migrate
```
