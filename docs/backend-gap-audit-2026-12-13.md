# MaxX backend audit — 13 December 2026

Source: `MaxX - Requirements.docx` was treated as product requirements, and the frontend API calls and backend source were checked. The frontend repository was read only. The backend working tree contained unrelated changes before this audit; they were retained.

## ရှိပြီး

- `GET /store/maxx/catalog` and `/options` exist locally under `src/api/store/maxx/catalog`. They are currently **untracked by Git**. The catalog filters published products to the publishable key's selected sales channel, requires an explicit channel when a key covers several, provides the requested search/filter/sort/page fields, and only marks an explicit guaranteed model fitment as guaranteed. Existing catalog filter unit tests cover key cases.
- OTP, guest cart, MaxX checkout idempotency, saved order before Viber handoff, order history/detail, masked phone tracking, after-sales cases, admin compatibility and motorcycle management, payment verification, delivery progression, audit events, and reports have existing code.
- `medusa-config.ts` reads `STORE_CORS`, `AUTH_CORS`, and `ADMIN_CORS` from environment configuration. The local backend `.env` includes `http://localhost:5173` in store and auth origins. The frontend Vite dev server proxies `/store` to the configured backend.

## ပြင်ရန် / implemented in this audit

- Checkout now accepts and stores `delivery_preference: "consult"` separately from `direct_delivery`. Frontend `CheckoutFlow.tsx` currently maps the Help me choose choice to `direct_delivery`; it must send `consult` after the backend release.
- `POST /store/maxx/vouchers/validate` quotes the current cart using the same voucher eligibility, usage-limit, discount, and optional tier-pricing logic as checkout. A per-customer-limited voucher requires customer authentication. The quote is indicative; checkout validates again.
- `GET /store/maxx/pricing/tiers?variant_id=...` returns active quantity tiers in MMK.
- `GET /store/maxx/products/:id/attributes` returns visible admin-configured field definitions and values for a published product in the selected key channel.
- Checkout now checks current calculated MMK variant price and available stock in the cart sales channel before writing the order. A changed cart price returns `MAXX_CART_PRICE_CHANGED`; insufficient stock returns `MAXX_OUT_OF_STOCK`. A later staff confirmation still needs its own stock check. Reservation remains controlled by existing configuration.
- `deploy/env.production.example` now lists `https://ecom.winterarc.asia` in store and auth CORS. Set the real server `.env` to the actual storefront origins and restart the backend; editing the example alone cannot change live CORS. Include `http://localhost:5173` on a development backend only when browser requests go directly there.

## ပြင်ရန် / outstanding

- The catalog files are untracked. Add them to a commit, push, and run the existing backend deployment workflow. Inspect the deployed revision and proxy routing if live 404 continues after release. A deployed route with no publishable key should return an auth error, not 404.
- Add a maintained Myanmar township dataset and read API. Region names exist in frontend reference data, while township remains free text. A canonical data source and update owner are needed before enforcing a selector.
- Admin CRUD for product field definitions/values, quantity tiers, and vouchers is incomplete in the custom admin UI. Built-in Medusa product/stock/pricing management and custom order flows cover parts of the requirement, but do not prove the complete requested staff workflow.
- Wishlist is currently device local in the frontend; account sync API is absent. Reorder is a frontend cart action and must recheck current prices and stock before a new checkout. Public tracking should gain rate limiting. Staff confirmation stock validation, permission granularity, shipment receipt upload, content management, and full audit coverage need further end-to-end review.
- The user-facing frontend must consume voucher quote, tier list and configurable attribute schema. Backend support alone does not change existing screens.

## Client decision လိုရန်

Set delivery-fee rules; pending-order stock reservation and duration; unanswered-order expiry; wholesale tier calculation across variants; split dispatch; approved payment methods; return/cancellation rules; notification channels; support hours. No new value was chosen in this audit.

## Endpoint status and deployment

- Local HTTP `localhost:9000`: connection refused because no backend process was running. Static route and type checks passed.
- Live `https://apimedusa.winterarc.asia`: outbound connection was blocked by the execution proxy, so the reported 404 and live preflight result could not be independently reproduced. The untracked catalog routes are a concrete reason they may be absent from the deployed revision; verify the actual revision before treating this as the sole cause.
- Deployment: commit the catalog directory and this change, push through `.github/workflows/deploy.yml`, ensure the server's `STORE_CORS`/`AUTH_CORS` include the storefront origin, restart via the deployment process, then probe both endpoints with `x-publishable-api-key` and an `OPTIONS` request with the browser `Origin`.

## Contract examples and frontend migration

`POST /store/maxx/vouchers/validate` with publishable key:

```json
{"code":"SAVE10","cart_id":"cart_123"}
```

```json
{"valid":true,"code":"SAVE10","subtotal_mmk":50000,"discount_mmk":5000,"total_mmk":45000,"minimum_order_mmk":0}
```

Errors return `{ "code": "VOUCHER_NOT_FOUND" }` or the relevant voucher/cart/auth code. Use this quote in the cart, then send the same voucher code to checkout. Refresh the cart and retry if checkout reports changed price or stock.

`GET /store/maxx/pricing/tiers?variant_id=variant_123`:

```json
{"variant_id":"variant_123","currency_code":"mmk","tiers":[{"min_qty":5,"max_qty":9,"tier_price_mmk":45000}]}
```

`GET /store/maxx/products/prod_123/attributes`:

```json
{"product_id":"prod_123","fields":[{"key":"material","label_my":"ပစ္စည်းအမျိုးအစား","label_en":"Material","field_type":"text","is_required":false,"sort_order":1,"value_my":"သံ","value_en":"Steel","value":null}]}
```

Send `sales_channel_id` on the attribute endpoint when the key covers several channels. For Help me choose, change the frontend request body to `"delivery_preference":"consult"`; display `consult` distinctly in order summaries. Existing `direct_delivery` and `bus_gate` values are unchanged.

## Verification

- `npx tsc --noEmit -p apps/backend/tsconfig.json` passed.
- `npx eslint` on the touched API/workflow/module files passed.
- A direct Node smoke assertion for the catalog filter passed.
- The configured unit runner could not start on this Windows host because `@swc/core` native binding failed to materialize in its secure cache. The npm test script also uses POSIX inline environment assignment, which PowerShell/cmd cannot execute as written. There are no existing HTTP integration spec files under `apps/backend/integration-tests/http`; the PostgreSQL port was reachable, but the same SWC issue prevents running a new Medusa HTTP suite here. Release should be gated on unit and HTTP integration tests in the CI/Linux environment.
