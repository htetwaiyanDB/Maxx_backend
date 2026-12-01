# MaxX backend - requirements gap analysis

- Date: 2026-11-29
- Companion to `BACKEND_AUDIT_REPORT.md`
- Status legend: **Done** = implemented and verified in code; **Partial** = implemented but a rule, guard or automated test is missing; **Missing** = nothing in the repo.

The client requirement set is organised in 20 phases. The phase *numbers* below follow the work order used for this engagement and are grouped by requirement area - confirm the numbering against the client document (see `CLIENT_DECISIONS_REQUIRED.md`, Q1). Every "Done" row was read in code; nothing is rated Done from memory.

## 1. Matrix

| # | Requirement area | Status | Evidence | Gap / action |
| --- | --- | --- | --- | --- |
| 1 | MMK-only store, single-country shipping | Done | `modules/maxx/checkout.ts` (`MAXX_CURRENCY_CODE`), `medusa-config.ts` (region/store policies, hidden country column) | - |
| 2 | Motorcycle brand/model catalog | Done | `models/motorcycle-brand.ts`, `models/motorcycle-model.ts`, `api/admin/maxx/motorcycle-*`, `api/store/maxx/brands` | Bulk import for thousands of models |
| 3 | Product-to-bike compatibility with year range | Done | `models/product-compatibility.ts`, `api/admin/maxx/compatibilities`, `api/store/maxx/compatibility` | Bulk CSV import; store query only filters by `model_id`/`brand_id` |
| 4 | Burmese/English product fields | Partial | `name_my`/`name_en` on brands, models, attributes; `search/product.ts` | Product titles/descriptions rely on Medusa translations, not seeded |
| 5 | Quantity tier pricing | Partial | `models/quantity-price-tier.ts`, `api/store/maxx/pricing`, `selectQuantityTier` | Checkout applies tiers only when `MAXX_APPLY_TIER_PRICING=true`; tiers are not Medusa price lists, so cart prices can differ from the order total |
| 6 | Phone sign-up/sign-in via SMS OTP | Done | `modules/maxx/otp/*` (hashed codes, 5 attempts, 60s resend, 5/hour), `api/store/maxx/auth/otp/*`, `merge-guest-cart` | SMS/email template localisation |
| 7 | Cart and guest-cart merge | Done | `workflows/maxx/merge-guest-cart.ts`, OTP verify with `cart_id` | - |
| 8 | Checkout with delivery details | Done | `api/store/maxx/checkout`, `normalizeCheckoutProfile` (`direct_delivery` / `bus_gate`) | `delivery_fee_mmk` is always 0 - no fee rule engine |
| 9 | Duplicate order prevention | Done | idempotency key + unique index + cart metadata replay | "One active order per phone" rule not decided (Q2) |
| 10 | Order number / display id | Done | `generateMaxxDisplayId` -> `MAXX-YYMMDD-XXXXXX` | - |
| 11 | Stock control | Partial | `lib/inventory-reservations.ts`, TTL job, release on cancel/expiry | No consumption on delivery (R1); off by default; needs `MAXX_STOCK_LOCATION_ID` (Q4) |
| 12 | Bank transfer payment + proof | Partial | `payment-proof`, `verify-payment`, `resolve-refund`, `MAXX_PAYMENT_INSTRUCTIONS` | Proof is a URL string, not an upload; no gateway; no partial payment |
| 13 | Order confirmation | Done | `confirm-details` admin route, `confirmed_at`, `ORDER_CONFIRMATION_EXPIRY_HOURS` | - |
| 14 | Fulfilment stages, packing list, dispatch | Done | `fulfillment-stage`, `dispatch`, `packing-slip-data`, `delivery-status` | Does not touch Medusa fulfilment or stock |
| 15 | Delivery tracking / bus-gate arrival | Done | `delivery_tracking`, `maxx.delivery.arrived_at_gate` event | - |
| 16 | Cancellation (customer and staff) | Done | `api/store/orders/[order_id]/cancel` (status whitelist + unpaid), admin cancel, reservation release | Cancellation window in hours not enforced (Q6) |
| 17 | After-sales (return/exchange/warranty) | Done | `models/after-sales-case.ts`, store + admin routes, photo URLs, resolution JSON | No SLA/overdue tracking |
| 18 | Vouchers / promotions | Done | `models/voucher.ts`, eligibility + usage limits, discount in checkout | No stacking rule (Q7); usage counted by order scan (R9) |
| 19 | Reports and CSV export | Done | `api/admin/maxx/reports`, `reports/orders-csv` | No scheduled email report |
| 20 | Notifications and API documentation | Partial | `subscribers/maxx-notification-dispatcher.ts` (7 events, bearer token), `/docs/maxx` + JSON/YAML/CSV | Webhook receiver is external; no retry/outbox; OpenAPI hand-maintained |

Supporting items outside the 20 numbered areas:

| Item | Status | Note |
| --- | --- | --- |
| Admin dashboard UI for MaxX | Missing | `src/admin` has no widgets/pages; staff use HTTP |
| Automated integration tests | Missing | unit suites only |
| Audit trail | Done | `maxx_audit_event`, written by every mutation |
| Search index (MMK price + compatibility) | Done | `search/product.ts`, `search/helpers/*` |
| Seed data | Done | `migration-scripts/initial-data-seed.ts`, `scripts/seed-motorcycle-parts.ts` |

## 2. Blocking items before go-live

1. **Inventory consumption (R1)** - decide: convert the hold into a stock adjustment on dispatch, *or* create a Medusa order and fulfil it. Without this, stock never decreases.
2. **Stock reservation switched on** - `STOCK_RESERVATION_ENABLED=true` plus `MAXX_STOCK_LOCATION_ID`, otherwise item 11 is effectively off.
3. **Admin UI** - staff cannot run the shop through Swagger. The MaxX Orders list (`/app/maxx-orders`) covers finding and exporting orders; the detail pages, status actions and catalog screens are still missing.
4. **Tier pricing** - pick the single source of truth (order snapshot vs Medusa price list), then either enable the flag permanently or remove the branch.
5. **Integration tests** for checkout, auth middleware, cancellation and reservation release.

## 3. အနှစ်ချုပ် (MY)

လိုအပ်ချက် ၂၀ ပိုင်းကို ကြည့်ရာမှာ အဓိက အပိုင်းအများစု (catalog၊ compatibility၊ OTP အကောင့်ဝင်ခြင်း၊ checkout၊ order အခြေအနေ၊ ပို့ဆောင်မှု၊ ပယ်ဖျက်ခြင်း၊ after-sales၊ voucher၊ report) က အလုပ်ဖြစ်နေပါတယ်။

အားနည်းချက် ၅ ချက်ကို အရင် ဖြေရှင်းဖို့ လိုပါတယ် - (၁) ပစ္စည်းပို့ပြီးချိန် stock လျော့ခြင်း မရှိသေးပါ၊ (၂) stock ကိုင်ထားမှု (reservation) ကို ဖွင့်ထားဖို့ လိုပါတယ်၊ (၃) admin dashboard မျက်နှာပြင် မရှိသေးပါ၊ (၄) အရေအတွက်အလိုက် စျေးနှုန်း (tier pricing) ကို ဘယ်နေရာက အဓိက သတ်မှတ်မလဲ ဆုံးဖြတ်ဖို့ လိုပါတယ်၊ (၅) integration test များ ရေးဖို့ လိုပါတယ်။

## 4. How each status was verified

| Status | Evidence required |
| --- | --- |
| Done | Route file, workflow/step and model all read; behaviour matches the requirement; a pure rule is covered by a unit test |
| Partial | Code exists but a decision, env flag or downstream effect is missing, or no test covers it |
| Missing | No file in `apps/backend/src` implements it |

No row in this matrix relies on a roadmap document; anything not found in code is marked Missing rather than assumed planned.

