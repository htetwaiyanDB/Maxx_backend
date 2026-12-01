# MaxX Motorcycle Parts backend - audit report

- Date: 2026-11-29
- Repo: `maxx-medusa-backend` (`@dtc/backend`, Medusa 2.x, Node 22, PostgreSQL 15)
- Package manager: npm (`package-lock.json`)
- Audit type: static review of `apps/backend/src`, plus `tsc --noEmit`, `medusa lint`, `medusa build`, `jest` (unit)
- Related deliverables: `REQUIREMENTS_GAP_ANALYSIS.md`, `DATABASE_SCHEMA_AUDIT.md`, `API_AUDIT_REPORT.md`, `SECURITY_AUDIT_REPORT.md`, `IMPLEMENTATION_PLAN.md`, `CLIENT_DECISIONS_REQUIRED.md`, `TEST_RESULTS.md`

## 1. Executive summary (EN)

The backend is a working, custom "commerce light" implementation on top of Medusa 2.x. Instead of using Medusa's cart-to-order pipeline, MaxX keeps its own `maxx_order` aggregate in the custom `maxx` module and treats the Medusa `cart` only as an input snapshot. That choice drives most of the strengths (fast checkout, Burmese-first fields, staff workflow fields, no dependency on Medusa payment/fulfilment providers) and most of the remaining risks (no Medusa order/fulfilment/inventory linkage, manual payment verification, stock only held - never consumed).

What is genuinely complete and production-shaped: motorcycle catalog + compatibility model, quantity-tier pricing, SMS OTP phone auth with rate limiting, idempotent checkout, order lifecycle state machine with audit trail, manual bank-transfer payment verification, delivery/dispatch tracking, cancellations and after-sales, CSV/report endpoints, OpenAPI docs, notification webhook dispatch.

What is missing or partial: admin dashboard UI for MaxX (API only), automated payment gateway, inventory consumption on delivery, integration tests, several client-side business rules that need a decision (duplicate-order policy, tier-pricing switch, reservation TTL, stock location).

Verification on this machine (latest run, after the Phase 0 hardening): `tsc --noEmit` 0 errors, `medusa lint` no issues, `medusa build` success (backend 33.52s, admin 42.82s), Jest 8 suites / 90 tests passing.

## 2. အနှစ်ချုပ် (MY)

ဒီ backend က Medusa v2 ပေါ်မှာ MaxX အတွက် သီးသန့် order စနစ်ကို တည်ဆောက်ထားတာပါ။ Medusa ရဲ့ default checkout/order ကို မသုံးဘဲ `maxx_order` ဆိုတဲ့ ကိုယ်ပိုင် table မှာ order တွေကို သိမ်းပြီး၊ cart ကို input snapshot အဖြစ်ပဲ ယူပါတယ်။

အလုပ်ဖြစ်နေတဲ့ အပိုင်းတွေ - motorcycle အမှတ်တံဆိပ်/မော်ဒယ် စျေးကွက် data၊ အရေအတွက်အလိုက် စျေးနှုန်း (tier pricing)၊ ဖုန်းနံပါတ် OTP အတည်ပြုခြင်း၊ duplicate မဖြစ်စေတဲ့ checkout (idempotency)၊ order အခြေအနေ အဆင့်ဆင့် + audit log၊ ဘဏ်ငွေလွှဲ အတည်ပြုခြင်း၊ ပို့ဆောင်မှု/ပို့ပြီးအခြေအနေ၊ order ပယ်ဖျက်ခြင်း၊ after-sales (ပြန်အမ်း/လဲလှယ်)၊ report နဲ့ CSV export၊ API documentation၊ notification webhook။

လိုနေတာတွေ - admin dashboard အတွက် MaxX မျက်နှာပြင် (ယခု API ပဲ ရှိ)၊ အလိုအလျောက် ငွေပေးချေမှု (payment gateway)၊ ပစ္စည်းပို့ပြီးချိန် stock လျော့ခြင်း၊ integration test များ၊ နဲ့ client ဆုံးဖြတ်ချက် လိုအပ်တဲ့ စည်းမျဉ်းများ (order ထပ်ခွင့်၊ tier pricing အသုံးပြုမလား၊ stock ကိုင်ထားချိန်၊ stock location)။

စစ်ဆေးမှု ရလဒ် - TypeScript error မရှိ၊ lint သန့်၊ build အောင်မြင်၊ unit test ၇၃ ခု အားလုံး pass။

## 3. Stack and layout

| Item | Value |
| --- | --- |
| Framework | Medusa 2.x (`@medusajs/framework`, `@medusajs/medusa`) |
| Custom module | `src/modules/maxx` (models, service, migrations, OTP sub-module) |
| Secondary module | `src/modules/maxx/otp` (provider-based SMS: mock, Twilio) |
| DB | PostgreSQL 15+, migrations in `src/modules/maxx/migrations` |
| Docs | Hand-written OpenAPI 3.0.3 at `/docs/maxx` (+ JSON/YAML/CSV export) |
| Notifications | `subscribers/maxx-notification-dispatcher.ts` -> external webhook |
| Jobs | `jobs/expire-stale-orders.ts`, `jobs/release-expired-reservations.ts` |
| Admin extensions | none yet (`src/admin` holds only i18n + vite env types) |
| Tests | unit only: `src/**/__tests__/*.unit.spec.ts` |

## 4. Capability map

| Capability | Where | State |
| --- | --- | --- |
| Motorcycle brands/models | `models/motorcycle-brand.ts`, `models/motorcycle-model.ts`, `api/admin/maxx/motorcycle-*` | Done |
| Product-to-bike compatibility | `models/product-compatibility.ts`, `api/admin/maxx/compatibilities`, `api/store/maxx/compatibility` | Done |
| Quantity tier pricing | `models/quantity-price-tier.ts`, `api/store/maxx/pricing`, `selectQuantityTier` | Done (checkout gated by env flag) |
| Phone OTP auth | `modules/maxx/otp/*`, `api/store/maxx/auth/otp/*`, `workflows/maxx/{send,verify}-phone-otp.ts` | Done |
| Guest cart -> customer cart | `workflows/maxx/merge-guest-cart.ts` | Done |
| Checkout / order creation | `api/store/maxx/checkout`, `workflows/maxx/create-order.ts` | Done |
| Stock hold | `lib/inventory-reservations.ts`, `jobs/release-expired-reservations.ts` | Done behind `STOCK_RESERVATION_ENABLED` |
| Payment (bank transfer, manual) | `api/admin/maxx/orders/[id]/{payment-proof,verify-payment,resolve-refund}` | Done, manual |
| Order lifecycle / states | `workflows/maxx/order-mutation.ts`, `jobs/expire-stale-orders.ts` | Done |
| Delivery & dispatch | `api/admin/maxx/orders/[id]/{dispatch,delivery-status,fulfillment-stage}`, `packing-slip-data` | Done |
| Cancellation | `api/store/orders/[order_id]/cancel`, `api/admin/maxx/orders/[id]/cancel` | Done |
| After-sales | `models/after-sales-case.ts`, `api/store/orders/[order_id]/after-sales`, `api/admin/maxx/after-sales/[id]/resolve` | Done |
| Reports | `api/admin/maxx/reports`, `reports/orders-csv` | Done |
| Vouchers | `models/voucher.ts`, `assertVoucherEligibility`, usage limits in `create-order.ts` | Done |
| Audit trail | `models/maxx-audit-event.ts`, written by `order-mutation` and `finalize-checkout` | Done |
| Notifications | `subscribers/maxx-notification-dispatcher.ts` (7 events) | Done (webhook) |
| Inventory consumption on delivery | - | **Missing** |
| Admin UI for MaxX | `admin/routes/maxx-orders/page.tsx` (order list) | Partial: order list done, detail/action/catalog pages missing |
| Online payment gateway | - | **Missing** (by design, manual verification) |
| Integration tests | `integration-tests/setup.js` only | **Missing** |

## 5. Checkout flow as implemented

Route `POST /store/maxx/checkout` -> `runCreateMaxxOrder` (`workflows/maxx/create-order.ts`):

1. `prepare-checkout`
   - validates and normalises the idempotency key (`assertIdempotencyKey`, 8-128 chars)
   - replays an existing order with the same key (`replayed_order`, later steps no-op)
   - loads the cart via Query (`CART_FIELDS`), rejects missing/completed/non-MMK carts
   - rejects a cart that belongs to another customer (`MAXX_CART_OWNERSHIP_MISMATCH`)
   - replays the order id stamped in `cart.metadata.maxx_order_id` when that order is still active
   - normalises the profile and re-normalises the phone with `normalizePhone`
   - optionally applies quantity-tier prices (`MAXX_APPLY_TIER_PRICING=true`), then computes totals
   - validates the voucher (active, window, minimum subtotal, product/category eligibility, usage limits) and the discount
   - computes `reservation_expires_at` when reservations are enabled
2. `create-order-record`
   - inserts the `maxx_order` row; the unique index on `idempotency_key` is the real duplicate guard, and a losing racer reads back the winner's row
   - retries a `display_id` unique clash up to 5 times; compensation deletes the row
3. `reserve-order-stock`
   - holds inventory at the stock location via `reserveCheckoutStock` (only when `STOCK_RESERVATION_ENABLED=true`); compensation releases it
4. `finalize-checkout`
   - stamps `cart.metadata` (`maxx_order_id`, `maxx_order_display_id`, `maxx_checked_out_at`)
   - writes the `order.created` audit event with reservation ids
   - emits `maxx.order.created`; compensation restores the previous cart metadata

The response is `toPublicOrder(...)` - a deliberately narrow projection that drops `metadata`, `idempotency_key` and the verifying staff id.

Duplicate protection is layered on purpose: workflow lock -> idempotency-key lookup -> unique-index race recovery -> cart-metadata replay. Repeating a submit is safe at any timing.

## 6. Architectural findings

### Strengths

- Business logic lives in workflows and steps; routes only translate HTTP. This matches Medusa conventions and keeps the flow testable.
- Money is computed server-side from the cart plus the tier/voucher tables; the client never posts prices, so price tampering is not possible.
- Order rows keep a full `items_snapshot`, so a later product or price change never rewrites history.
- Every staff action goes through `runMaxxOrderMutation`, which writes `maxx_audit_event` rows - the audit trail is a side effect of the mutation, not an optional extra.
- Cancellation, expiry and the reservation TTL job all release stock through one helper (`releaseOrderStockReservations`), so a double release cannot happen.
- Customer-facing payloads are projections (`toPublicOrder`), so internal provenance does not leak by accident.



### Risks / design notes

| # | Finding | Impact | Where |
| --- | --- | --- | --- |
| R1 | A MaxX checkout never creates a Medusa `order`, never completes the cart and never runs a fulfilment workflow. Stock is only *held* (reservation), then released or forgotten. | Inventory levels never decrease; without `STOCK_RESERVATION_ENABLED` no stock is controlled at all, so overselling is possible. Anything reading Medusa orders sees nothing. | `workflows/maxx/create-order.ts`, `lib/inventory-reservations.ts` |
| R2 | The cart is left open (`completed_at` stays null), guarded only by metadata. | The storefront can keep editing a cart that already produced an order. | `finalize-checkout` |
| R3 | Payment is manual: staff record evidence and verify the amount. | Bank-transfer reconciliation is human; no gateway, no automatic matching. | `api/admin/maxx/orders/[id]/{payment-proof,verify-payment}` |
| R4 | Payment proof is a list of URL strings, not uploads. | Evidence lives on an external host; nothing validates or stores the file. | same |
| R5 | `releaseOrderStockReservations` lists up to 10 000 reservations by `created_by` and filters in memory, because the inventory module supports neither `external_id` nor metadata filters. | Correct today, but the scan grows with total MaxX reservations. | `lib/inventory-reservations.ts` |
| R6 | No admin UI: staff work orders through raw HTTP calls. | Operationally heavy; the biggest usability gap against the requirement list. | `src/admin` (order list page only) |
| R7 | The OpenAPI document is hand-maintained. | It drifts from the code (checkout was missing until this audit). | `api/docs/maxx/openapi` |
| R8 | Status columns are free text with no enum or check constraint. | A typo in a mutation creates a state that guards and jobs silently ignore. | `models/maxx-order.ts` |
| R9 | Voucher usage is counted by scanning orders (`take: 10000`) inside the checkout step. | Correct and self-healing, but O(n) per checkout and racy for the last slot across two carts. | `assertVoucherUsageLimits` |
| R10 | Only unit tests exist; no HTTP integration suite. | Checkout, auth middleware and inventory behaviour are unverified end-to-end. | `integration-tests/` |


## 7. Verification (this machine, 2026-11-29)

| Check | Command | Result |
| --- | --- | --- |
| Types | `cd apps/backend && npx tsc --noEmit` | 0 errors |
| Lint | `cd apps/backend && npm run lint` | `No lint issues found` |
| Build | `cd apps/backend && npm run build` | success - backend 33.52s, admin frontend 42.82s (53.09s wall) |
| Unit tests | `cd apps/backend && npx jest` (TEST_TYPE=unit) | 8 suites, 90 tests, all pass (21.4s) |
| Integration | `npm run test:integration:http` | not run - needs a reachable PostgreSQL with a migrated DB |

Details in `TEST_RESULTS.md`.

## 8. Fixes applied during this audit

- `jobs/release-expired-reservations.ts` now actually releases stock (`releaseOrderStockReservations`), clears `reservation_expires_at` and records `released_reservations` in the audit metadata.
- `lib/inventory-reservations.ts`: the stock location is resolved from `Modules.STOCK_LOCATION` (was `Modules.INVENTORY`); reservation lookup no longer filters on the unsupported `external_id` and identifies MaxX rows by `created_by` + `metadata.maxx_order_id`.
- Added `lib/request-auth.ts` (`MaxxAuthContext`, `getAuthContext`, `requireCustomerId`) and removed every inline `req.auth_context as {...}` cast.
- `api/middlewares.ts`: admin MaxX routes require `authenticate("user", ["session","bearer","api-key"])`; checkout/cancel/after-sales require `authenticate("customer", ["session","bearer"])`. Public MaxX catalog, pricing, compatibility and OTP routes stay open by design.
- `workflows/maxx/create-order.ts`: step ids renamed (`prepare-checkout`, `create-order-record`, `reserve-order-stock`, `finalize-checkout`); the "order missing" guard moved into the finalize step (a throw inside `transform` never surfaces); simplified `transform` output.
- `api/store/orders/[order_id]/cancel` now answers with `toPublicOrder`, so the cancellation response no longer exposes internal columns.
- `api/docs/maxx/openapi/route.ts`: documented `POST /store/maxx/checkout` including every error code.
- New `src/modules/maxx/__tests__/checkout.unit.spec.ts` - 20 tests over the pure checkout rules.

## 9. Verdict

The checkout and order-creation phase is functionally complete and can be exercised with real customers, provided `STOCK_RESERVATION_ENABLED` is on and the stock location is configured - otherwise stock is not controlled at all (R1). The platform is ready for a staff-operated pilot through the API. Before a public launch the client must decide the inventory-consumption model (R1), and the admin UI (R6) plus integration tests (R10) should be the next phase.

| Area | Score (0-5) | Note |
| --- | --- | --- |
| Catalog & compatibility | 4 | Complete model, no admin UI |
| Pricing & vouchers | 3.5 | Tier pricing not wired into Medusa price lists; voucher race |
| Auth & security | 4 | OTP hardened, RBAC via env allow-list |
| Checkout & orders | 4.5 | Idempotent, audited, snapshot-based |
| Inventory | 2 | Hold/release only, no consumption |
| Payment | 2.5 | Manual verification, no gateway |
| Fulfilment & delivery | 3.5 | Rich states, no stock effect |
| Reporting | 3 | CSV + summary, no scheduled reports |
| Admin UX | 1 | API only |
| Tests & CI | 2.5 | Unit only, no integration, no pipeline |
