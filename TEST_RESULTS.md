# MaxX backend - test results

- Date: 2026-11-29
- Host: Windows, Node 22, npm (workspace root `maxx-medusa-backend`)
- All commands were run from `apps/backend`
- The raw console output was captured during the audit run and is not committed (scratch only); the numbers below are copied verbatim from it

## 1. Summary

| Check | Command | Exit code | Result |
| --- | --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | 0 | no type errors |
| Lint (Medusa) | `npm run lint` | 0 | `info: No lint issues found.` |
| Unit tests | `TEST_TYPE=unit npx jest` | 0 | 8 suites, 90 tests, all passed (21.4 s) |
| Build | `npm run build` | 0 | backend 33.52 s, admin frontend 42.82 s (53.09 s wall) |
| Integration (HTTP) | `npm run test:integration:http` | not run | requires a reachable PostgreSQL with migrations applied |
| Integration (modules) | `npm run test:integration:modules` | not run | no module integration suites exist |

The run above is the second pass on 2026-11-29, after the Phase 0 hardening (status guards, runtime config validation, DB index/constraint migration). The first pass, before those changes, was 6 suites / 73 tests with a backend build of 37.05 s.

## 2. Unit test suites

| Suite | Tests | Scope |
| --- | --- | --- |
| `src/modules/maxx/__tests__/checkout.unit.spec.ts` | 20 | checkout rules (new in this audit) |
| `src/lib/__tests__/maxx-status.unit.spec.ts` | 7 | canonical status sets, guards, `assertMaxxStatusChanges` |
| `src/lib/__tests__/maxx-config.unit.spec.ts` | 10 | env parsing, defaults, boot validation codes |
| `src/modules/maxx/__tests__/session.unit.spec.ts` | - | phone-normalisation / session helpers |
| `src/modules/maxx/otp/__tests__/code.unit.spec.ts` | - | code generation, hashing, comparison |
| `src/modules/maxx/otp/__tests__/otp-service.unit.spec.ts` | - | challenge lifecycle, attempts, cooldown |
| `src/modules/maxx/otp/__tests__/sms-providers.unit.spec.ts` | - | mock and Twilio providers |
| `src/workflows/maxx/__tests__/phone-auth-workflows.unit.spec.ts` | - | send/verify OTP workflows |
| **Total** | **90** | |

## 3. What the new checkout suite covers

| Group | Cases |
| --- | --- |
| `assertIdempotencyKey` | trims, enforces 8-128 characters, rejects non-strings and blanks |
| `normalizeCheckoutProfile` | defaults, trims names, validates delivery preference, rejects unknown values |
| `normalizeCheckoutNote` | empty -> null, trims, enforces the length cap |
| `computeOrderTotals` | discount never pushes the total below zero, integer rounding |
| `selectQuantityTier` | boundary matching on `min_qty`/`max_qty`, open-ended top tier, no match |
| `generateMaxxDisplayId` | `MAXX-YYMMDD-` prefix, six-character random suffix, no ambiguous 0/O/1/I characters |
| `buildCheckoutItems` | MMK minor-unit snapshot, tier price applied only when enabled, totals from the snapshot |
| `assertVoucherEligibility` | product and category eligibility, ineligible cart rejection |
| `isActiveMaxxOrderStatus` | `cancelled`/`expired` are inactive, everything else active |
| `toPublicOrder` | public projection, hides `idempotency_key`, `metadata` and the verifying staff id, strips `verified_by` from payment verification |

### 3.1 Hardening suites added for the next phase

| Suite | Cases |
| --- | --- |
| `maxx-status.unit.spec.ts` | every documented order/payment/delivery/after-sales value is accepted; typos, wrong casing, numbers, `null`/`undefined` are rejected; `assertMaxxStatusChanges` ignores non-status fields and throws the field-specific code (`MAXX_INVALID_ORDER_STATUS`, `MAXX_INVALID_PAYMENT_STATUS`, `MAXX_INVALID_DELIVERY_STATUS`) |
| `maxx-config.unit.spec.ts` | reads reservation/TTL/location/tier/cancellable/expiry values; empty environment falls back to 60 min TTL and 24/48 h expiry; blank, non-numeric and negative values fall back instead of becoming `0`/`NaN`; location id is trimmed; reservations without `MAXX_STOCK_LOCATION_ID` fail with `MAXX_STOCK_LOCATION_NOT_CONFIGURED`; an unknown cancellable status fails with `MAXX_CANCELLABLE_ORDER_STATUSES_INVALID`; the assertion lists every problem in one error |

## 4. Not covered (known gaps)

| Area | Risk | Plan |
| --- | --- | --- |
| Checkout route (HTTP) | auth middleware, status codes and replay behaviour untested end-to-end | Phase 5.1 integration suite |
| Inventory reservation/release | hold, TTL job and double-release protection only reasoned about statically | Phase 1.4 integration test |
| Admin routes | permission groups and audit writes untested | Phase 5.1 |
| `jobs/expire-stale-orders.ts` | status transitions untested | Phase 5.1 |
| Notification dispatcher | webhook payload and token untested | Phase 3.2 plus a test |
| Migration `Migration20261129120000` | SQL was never executed - no PostgreSQL was reachable, so it is compile-checked only | run `medusa db:migrate` on staging, then `validate constraint` for all five constraints |

### 4.1 Audit assumptions re-checked against the code

| Assumption from the earlier passes | Verified result |
| --- | --- |
| `MAXX_RESERVATION_SOURCE` exists and is what identifies a MaxX hold | Confirmed - exported in `lib/inventory-reservations.ts`, written as `created_by`, and used as the filter in `releaseOrderStockReservations` |
| Reservations carry `metadata.maxx_order_id` so a release finds only its own rows | Confirmed - `reserveCheckoutStock` writes `maxx_order_id`, `variant_id`, `cart_item_id`, `sales_channel_id`; the release filters on `metadata.maxx_order_id` |
| `GET /store/orders/:order_id/viber-handoff` is public (S11) | Confirmed - `api/middlewares.ts` authenticates only `POST` on checkout, cancel and after-sales, so the handoff route has no auth by design |
| Custom routes inherit no authentication | Confirmed - the same file is the only place `/admin/maxx/{*splat}` and the customer routes get `authenticate(...)` |

## 5. Reproduce

```bash
cd apps/backend

npx tsc --noEmit

npm run lint

# unit tests (TEST_TYPE is what selects the jest project)
$env:TEST_TYPE = "unit"; $env:NODE_OPTIONS = "--experimental-vm-modules"; npx jest

# single file
npx jest -- src/modules/maxx/__tests__/checkout.unit.spec.ts

npm run build
```

For the integration suites (PowerShell), point `DATABASE_URL` at a disposable database first, then:

```bash
$env:TEST_TYPE = "integration"; npm run test:integration:http
```

`--forceExit` was used for the unit run because the Medusa test environment keeps background handles open; it is not needed in CI with `--detectOpenHandles` analysis.

## 6. အနှစ်ချုပ် (MY)

စစ်ဆေးမှု အားလုံး အောင်မြင်ပါတယ် - TypeScript error မရှိ၊ lint သန့်၊ unit test ၉၀ ခု အားလုံး pass၊ build အောင်မြင် (backend ၃၃.၅ စက္ကန့်၊ admin frontend ၄၃ စက္ကန့်)။

ဒီ audit မှာ checkout စည်းမျဉ်းတွေအတွက် test အသစ် ၂၀ ခု၊ status စစ်ဆေးမှုအတွက် ၇ ခု၊ environment/config စစ်ဆေးမှုအတွက် ၁၀ ခု ထပ်ထည့်ထားပါတယ် (idempotency key၊ ဖုန်းနံပါတ်/profile၊ voucher အကျုံးဝင်မှု၊ tier စျေးနှုန်း၊ order နံပါတ်၊ public order projection၊ status တန်ဖိုးများ၊ config default များနဲ့ boot error code များ)။

မစစ်ရသေးတာက HTTP integration test တွေပါ - database တစ်ခု လိုအပ်တဲ့အတွက် ဒီစက်မှာ မ run ရသေးပါ။ ဒါကို နောက် phase မှာ ထည့်သွင်းဖို့ အစီအစဉ်ရှိပါတယ်။
