# MaxX backend - implementation plan

- Date: 2026-11-29
- Inputs: `BACKEND_AUDIT_REPORT.md`, `REQUIREMENTS_GAP_ANALYSIS.md`, `DATABASE_SCHEMA_AUDIT.md`, `API_AUDIT_REPORT.md`, `SECURITY_AUDIT_REPORT.md`
- Estimates assume one backend developer familiar with Medusa 2.x; they exclude client review time and design work.

## Phase 0 - done during this audit (already merged)

| Task | Files | State |
| --- | --- | --- |
| Release stock on reservation expiry | `jobs/release-expired-reservations.ts` | Done |
| Correct reservation lookup and stock-location module | `lib/inventory-reservations.ts` | Done |
| Shared auth helpers, no inline casts | `lib/request-auth.ts`, admin/store routes | Done |
| Authentication for admin and customer routes | `api/middlewares.ts` | Done |
| Checkout workflow step ids, guard placement, typing | `workflows/maxx/create-order.ts`, `order-mutation.ts` | Done |
| Cancellation response projection | `api/store/orders/[order_id]/cancel/route.ts` | Done |
| Checkout documented in OpenAPI | `api/docs/maxx/openapi/route.ts` | Done |
| Unit tests for checkout rules | `modules/maxx/__tests__/checkout.unit.spec.ts` (20 tests) | Done |

## Phase 0.1 - groundwork for the next phase (done, ready for review)

| Task | Files | Why it was needed now |
| --- | --- | --- |
| Canonical status sets plus write-time guards (D1) | `lib/maxx-status.ts`, `workflows/maxx/order-mutation.ts`, `workflows/maxx/after-sales.ts` | Every staff/customer status write now fails with `MAXX_INVALID_*` instead of storing a state no job understands; Phase 2 action buttons inherit the validation |
| Index and check-constraint migration (D1, D2, D9) | `modules/maxx/migrations/Migration20261129120000.ts` | Report, TTL and cancellation queries become index scans; constraints are `not valid` so existing rows never block a deploy |
| Runtime config reader plus boot validation (1.3) | `lib/maxx-config.ts`, `medusa-config.ts`, `.env.template` | `STOCK_RESERVATION_ENABLED=true` without `MAXX_STOCK_LOCATION_ID` now fails the boot with `MAXX_STOCK_LOCATION_NOT_CONFIGURED` |
| Config used by the callers that read it inline | `jobs/expire-stale-orders.ts`, `api/store/orders/[order_id]/cancel/route.ts` | Removes a real bug: a non-numeric `ORDER_*_EXPIRY_HOURS` produced `NaN` and expired every matching order |
| Unit tests for both modules | `lib/__tests__/maxx-status.unit.spec.ts` (7), `lib/__tests__/maxx-config.unit.spec.ts` (10) | Verified: 90 unit tests green, `tsc` clean, lint clean, build 33.52s |

Verified in `TEST_RESULTS.md` §1-3.1. Nothing here changes the HTTP contract, so it is safe to ship before any client decision.

## Phase 1 - inventory correctness (P0, ~3 days)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 1.1 | Decide and implement stock consumption: on dispatch (or delivery), convert the held reservation into a real stock adjustment via `inventory.adjustInventoryLevels` inside a workflow step | Dispatching an order reduces on-hand quantity by the ordered amount exactly once; a repeated dispatch is a no-op |
| 1.2 | Handle reservation release when an order is paid but later cancelled before dispatch | Levels unchanged (the hold is dropped, not double-adjusted) |
| 1.3 | ~~Add `MAXX_STOCK_LOCATION_ID` to `.env.template` and validate it at boot~~ | Done in Phase 0.1 (`lib/maxx-config.ts`, `medusa-config.ts`) |
| 1.4 | Integration test: checkout -> expire -> stock returns; checkout -> dispatch -> stock decreases | Suite passes against a disposable PostgreSQL |

## Phase 2 - admin dashboard (P1, ~8 days)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 2.1 | Order list page with filters (status, payment, phone, date) using `@medusajs/ui` `DataTable` | Done: `src/admin/routes/maxx-orders/page.tsx` reads `GET /admin/maxx/orders` (search by order number/phone/name, status, payment, delivery and date filters, pagination, CSV export); staff can find an order without curl |
| 2.2 | Order detail page: timeline from `maxx_audit_event`, payment panel, dispatch panel | Every existing admin endpoint is reachable from the UI |
| 2.3 | Status action buttons wired to the existing endpoints, with confirm dialogs | Same audit trail as the API |
| 2.4 | Catalog pages: brands, models, compatibility, tiers, vouchers (create/edit) | Replaces manual API calls |
| 2.5 | Burmese labels via `src/admin/i18n` | UI readable in Burmese |

## Phase 3 - payments and notifications (P1, ~6 days)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 3.1 | Payment evidence upload (object storage) with type/size limits, or a mandatory bank reference field | Evidence is immutable and non-forgeable by URL swap |
| 3.2 | Webhook retry/outbox for `maxx.*` events | A receiver outage loses nothing; failed events retry with backoff |
| 3.3 | Customer order history endpoints (`GET /store/orders`, `GET /store/orders/:id`) | Storefront can render "my orders" |
| 3.4 | Optional: integrate a real gateway (KBZ/Wave/2C2P) behind the same `payment_status` contract | Manual verification remains as fallback |

## Phase 4 - data and scale (P2, ~4 days)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 4.1 | ~~Migration: indexes from D2/D9, check constraints from D1~~ | Done in Phase 0.1 (`Migration20261129120000`); remaining work is `EXPLAIN` verification against production-sized data |
| 4.2 | `voucher_redemption` table (or `voucher_id` column) to replace the order scan | Voucher limits resolve in O(1) |
| 4.3 | Retention/purge job for `otp_challenge`, old audit events, payment evidence | Documented retention periods enforced |
| 4.4 | Pagination and search on admin list endpoints | No unbounded queries |

## Phase 5 - quality gate (P2, ~4 days)

| # | Task | Acceptance criteria |
| --- | --- | --- |
| 5.1 | Jest HTTP integration suite (auth matrix, checkout replay, cancel, after-sales, reservation release) | `npm run test:integration:http` green |
| 5.2 | CI pipeline: install -> tsc -> lint -> build -> unit -> integration | PR blocked on failure |
| 5.3 | OpenAPI drift check (compare registered routes with the spec) | Build fails when a route is undocumented |
| 5.4 | Load smoke test on `POST /store/maxx/checkout` (concurrent duplicate submits) | Exactly one order row per idempotency key |

## Sequencing rationale

Phase 1 first: without stock consumption the shop can oversell, and that risk grows with every order placed. Phase 2 next: staff are the operator of the system, and the API-only workflow is the highest daily friction. Phase 3 closes fraud and reliability gaps; Phase 4 and 5 are debt and safety nets that can run in parallel with business sign-off.

## Total

~25 developer days for Phases 1-5, of which 3 days are Phase 1 (the only true go-live blocker besides configuration).
