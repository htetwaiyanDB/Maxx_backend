# MaxX backend - API audit report

- Date: 2026-11-29
- Auth model: Medusa v2 file-based routes do **not** inherit authentication. Every route that reads `req.auth_context` must be listed in `src/api/middlewares.ts`. Admin MaxX routes use `authenticate("user", ["session","bearer","api-key"])`; customer routes use `authenticate("customer", ["session","bearer"])`.
- All MaxX routes resolve the `maxx` module (`MAXX_MODULE`) and never query the DB directly.

## 1. Store endpoints (customer / public)

| Method | Path | Auth | Purpose | Notes |
| --- | --- | --- | --- | --- |
| GET | `/store/maxx/brands` | publishable key | Active bike brands | Public catalog |
| GET | `/store/maxx/compatibility` | publishable key | Fitment for `model_id` or `brand_id` | 400 when neither is given |
| GET | `/store/maxx/pricing` | publishable key | Tier price for `variant_id` + `quantity` | Returns `tier_applied` |
| POST | `/store/maxx/auth/otp/send` | publishable key | Send SMS code | 60s resend, 5/hour, hashed code |
| POST | `/store/maxx/auth/otp/verify` | publishable key | Verify code, issue customer JWT, merge guest cart | `guest_order` purpose returns `token: null` |
| POST | `/store/maxx/checkout` | customer JWT | Create the MaxX order | Requires SMS-verified phone on the token; `x-idempotency-key` or body key |
| POST | `/store/orders/:order_id/cancel` | customer JWT | Customer cancels own order | Only `MAXX_CANCELLABLE_ORDER_STATUSES` and `payment_status=unpaid` |
| POST | `/store/orders/:order_id/after-sales` | customer JWT | Open a return/exchange/warranty case | Ownership checked by `customer_id` |
| GET | `/store/orders/:order_id/viber-handoff` | public | Viber deep link + support hours | Accepts id or `display_id`; no PII in the response |

## 2. Admin endpoints (staff)

| Method | Path | Permission group | Purpose |
| --- | --- | --- | --- |
| GET/POST | `/admin/maxx/motorcycle-brands` | ORDER (staff) | Brand catalog |
| GET/POST | `/admin/maxx/motorcycle-models` | ORDER (staff) | Model catalog |
| GET/POST | `/admin/maxx/compatibilities` | ORDER (staff) | Fitment mappings |
| GET | `/admin/maxx/orders` | ORDER | Staff order list behind the dashboard MaxX Orders page (`limit`/`offset`, status, `q`, `from`/`to`, `sort`) |
| POST | `/admin/maxx/orders/:id/confirm-details` | ORDER | Record customer confirmation |
| POST | `/admin/maxx/orders/:id/payment-proof` | PAYMENT | Staff records evidence (`media[]`, `claimed_amount_mmk`) |
| POST | `/admin/maxx/orders/:id/verify-payment` | PAYMENT | Accept/reject the transfer |
| POST | `/admin/maxx/orders/:id/resolve-refund` | PAYMENT | Close a refund |
| POST | `/admin/maxx/orders/:id/fulfillment-stage` | DELIVERY | Move the fulfilment stage |
| POST | `/admin/maxx/orders/:id/dispatch` | DELIVERY | Dispatch details (carrier/driver/plate) |
| POST | `/admin/maxx/orders/:id/delivery-status` | DELIVERY | Arrived at gate / delivered / failed |
| POST | `/admin/maxx/orders/:id/cancel` | ORDER | Staff cancellation |
| GET | `/admin/maxx/orders/:id/packing-slip-data` | DELIVERY | Packing-slip payload |
| POST | `/admin/maxx/after-sales/:id/resolve` | ADMIN | Resolve an after-sales case |
| GET | `/admin/maxx/reports` | ADMIN | Summary metrics |
| GET | `/admin/maxx/reports/orders-csv` | ADMIN | CSV export (accepts the `/admin/maxx/orders` filters) |

`requireStaff(req, res, group)` accepts a user in `MAXX_ADMIN_USER_IDS` or in `MAXX_<GROUP>_STAFF_IDS`; everyone else gets 403 `MAXX_STAFF_PERMISSION_DENIED`.

## 3. Documentation endpoints

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/docs/maxx` | public | Swagger UI |
| GET | `/docs/maxx/openapi` | public | OpenAPI JSON (hand-written) |
| GET | `/docs/maxx/openapi/yaml` | public | OpenAPI YAML |
| GET | `/docs/maxx/export?format=json\|csv` | public | Download spec or endpoint list |

The spec covers 24 paths (including `POST /store/maxx/checkout`). It is maintained by hand, so any new route must be added there manually (R7).

## 4. API-level findings

| # | Finding | Severity | Where |
| --- | --- | --- | --- |
| A1 | Custom routes had no authentication before this audit; `auth_context` was read without `authenticate(...)`. Fixed for all MaxX routes. | High (fixed) | `api/middlewares.ts` |
| A2 | `GET /store/orders/:order_id/viber-handoff` is public and reveals whether an order id/display id exists. Display ids are random-suffixed, so enumeration is hard. | Low | viber-handoff route |
| A3 | Error bodies are inconsistent between routes: checkout returns `{code, type}`, admin routes return `{code, message}`. | Low | all routes |
| A4 | Only checkout and OTP have documented request bodies; the remaining routes rely on `summary` only. | Medium | docs route |
| A5 | No pagination contract on `reports` or the catalog list endpoints. | Low | reports, catalog |
| A6 | No `GET /store/orders` (customer order list) or `GET /store/orders/:id` endpoint; a customer can only see an order through the checkout response or the Viber page. | Medium | missing route |
| A7 | `POST /store/orders/:order_id/after-sales` accepts photo URLs (strings), so the storefront must host the images. | Low | after-sales route |
| A8 | No idempotency guard on the admin mutation routes, so a double-click records two audit events. | Low | admin routes |
| A9 | Admin list endpoints have no filters/search, so staff cannot page through large catalogs. | Medium | admin catalog routes |

## 5. Response contract of the MaxX order

`toPublicOrder` returns: `id`, `display_id`, `customer_name`, `phone_number`, `region`, `township`, `delivery_preference`, `order_status`, `payment_status`, `delivery_status`, `items`, `subtotal_mmk`, `discount_mmk`, `delivery_fee_mmk`, `total_mmk`, `voucher_code`, `delivery_details`, `payment_instructions`, `payment_evidence`, `payment_verification` (decision/amount/verified_at/note only), `dispatch_details`, `delivery_tracking`, `viber_handoff_url`, `reservation_expires_at`, `confirmed_at`, `cancelled_reason`, timestamps. It deliberately omits `metadata`, `idempotency_key` and `verified_by`.
