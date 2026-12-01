# MaxX backend - database schema audit

- Date: 2026-11-29
- Source of truth: `apps/backend/src/modules/maxx/models/*.ts` and `apps/backend/src/modules/maxx/migrations/*.ts`
- Migrations present: `Migration20261126064321`, `Migration20261126071619`, `Migration20261127093622`, `Migration20261129120000` (indexes + status constraints, D1/D2/D9)
- Convention: every table is a custom module table owned by the `maxx` module; nothing extends a Medusa core table, and no module link (`src/links`) exists yet.

## 1. `maxx_order` (aggregate root)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text PK | `maxx_ord_...` |
| `display_id` | text, **unique** | customer-facing `MAXX-YYMMDD-XXXXXX` |
| `idempotency_key` | text, **unique** | duplicate guard for checkout |
| `customer_id` | text, nullable | Medusa customer id; null for staff-created orders |
| `customer_name`, `phone_number` | text | snapshot of the checkout profile |
| `region`, `township`, `delivery_preference` | text | `direct_delivery` \| `bus_gate` |
| `delivery_fee_mmk` | bigNumber, default 0 | never populated by checkout yet |
| `delivery_details` | json, nullable | gate/bus/address detail |
| `order_status` | text, default `pending` | free text, no enum |
| `payment_status` | text, default `unpaid` | `unpaid` -> `verification_pending` -> `paid` / `refunded` |
| `delivery_status` | text, default `unfulfilled` | packed / dispatched / arrived / delivered / failed |
| `items_snapshot` | json | array of frozen line snapshots (required for history) |
| `subtotal_mmk`, `discount_mmk`, `total_mmk` | bigNumber | MMK integers |
| `voucher_code` | text, nullable | code copy, not a foreign key |
| `viber_handoff_url` | text, nullable | |
| `payment_instructions` | json, nullable | copied from `MAXX_PAYMENT_INSTRUCTIONS` |
| `payment_evidence` | json, nullable | array of `{ media[], claimed_amount_mmk, payer_note, submitted_at, submitted_by_staff_id }` |
| `payment_verification` | json, nullable | `{ decision, received_amount_mmk, verified_at, verification_note, verified_by }` |
| `dispatch_details`, `delivery_tracking` | json, nullable | carrier, driver, plate, ETA |
| `reservation_expires_at` | timestamptz, nullable | drives the TTL job |
| `confirmed_at` | timestamptz, nullable | customer confirmed the order details |
| `cancelled_reason` | text, nullable | |
| `metadata` | json, nullable | `cart_id`, `sales_channel_id`, `note`, `tier_pricing_applied`, `source` |

## 2. Supporting tables

| Table | Key columns | Purpose |
| --- | --- | --- |
| `maxx_voucher` | `code` (unique), `discount_type`, `discount_value`, `starts_at`, `ends_at`, `minimum_order_mmk`, `total_usage_limit`, `per_customer_usage_limit`, `eligible_product_ids` json, `eligible_category_ids` json, `is_active` | Discount rules |
| `quantity_price_tier` | `product_id`, `variant_id`, `min_qty`, `max_qty`, `tier_price_mmk`, `currency_code`, `calculation_scope`, `is_active` | Tier pricing |
| `product_compatibility` | `product_id`, `variant_id`, `brand_id`, `model_id`, `year_from`, `year_to`, `variant`, `is_guaranteed` | Bike fitment |
| `motorcycle_brand` | `name`, `name_my`, `name_en`, `slug` (unique), `is_active`, `sort_order` | Brand catalog |
| `motorcycle_model` | `brand_id`, `name`, `name_my`, `name_en`, `model_year`, `trim`, `variant`, `metadata`, `is_active` | Model catalog |
| `after_sales_case` | `order_id`, `customer_id`, `case_type`, `status`, `item_references` json, `notes`, `photo_urls` json, `resolution` json | Return/exchange/warranty |
| `maxx_audit_event` | `entity_type`, `entity_id`, `action`, `actor_id`, `metadata` json | Append-only trail |
| `maxx_otp_challenge` | `phone_number`, `code_hash` (null when `OTP_PROVIDER=smspoh-verify`), `purpose`, `attempts`, `max_attempts`, `expires_at`, `verified_at`, `is_used`, `ip_address`, `device_id`, `metadata` | OTP state |
| `product_attribute_definition` | `key` (unique), `label_my`, `label_en`, `field_type`, `is_required`, `is_visible`, `sort_order` | Burmese/English spec fields |
| `product_attribute_value` | `product_id`, `definition_id`, `value_my`, `value_en`, `value` json | Values per product |

`maxx_order` is the only table with uniqueness constraints on business keys (`display_id`, `idempotency_key`), and those two are what make checkout idempotent.

## 3. Findings

| # | Finding | Severity | Recommendation |
| --- | --- | --- | --- |
| D1 | `order_status`, `payment_status`, `delivery_status`, `case_type`, `case_status`, `discount_type` are free text. | Medium | Add check constraints (or shared constants plus validation) so a typo cannot create an unknown state that jobs ignore. |
| D2 | No index on `maxx_order(customer_id)`, `(phone_number)`, `(order_status, created_at)`, `(voucher_code)`, `(reservation_expires_at)`. | Medium | Reporting, cancellation lookups and the TTL job filter these columns; add indexes in a new migration. |
| D3 | `voucher_code` is a string copy, and usage is counted by scanning orders. | Medium | Keep the copy for history, but add `voucher_id` (or a `voucher_redemption` table with unique `(voucher_id, order_id)`) so limits no longer need a full scan. |
| D4 | `items_snapshot` is a json blob, so no SQL can join order lines to products or aggregate sales per SKU without JSON parsing. | Medium | Acceptable for the order itself; add a normalized `maxx_order_line` table (or a materialized view) if reporting needs SKU aggregation. |
| D5 | No `region_id`/`currency_code` column; MMK is assumed everywhere. | Low | Fine while single-currency; add `currency_code` before a second currency. |
| D6 | No link to `product`, `customer` or `inventory_item` (`src/links` is absent). | Low | Intentional decoupling; document it so nobody adds an unguarded cross-module query later. |
| D7 | `reservation_expires_at` lives on the order, while the reservations themselves are inventory rows keyed by `metadata.maxx_order_id`. | Low | Works; if `releaseOrderStockReservations` gets slow (R5), add a `maxx_order_reservation` table for an indexed lookup. |
| D8 | `otp_challenge` stores `phone_number` in clear text with a hashed code. | Low (by design) | Codes are hashed with `OTP_HASH_SECRET`; add a retention/purge job for old challenges. |
| D9 | `maxx_audit_event` has no index on `(entity_type, entity_id)` or `created_at`. | Low | Add indexes; it is append-only and grows fastest. |
| D10 | PII (`phone_number`, `customer_name`, `delivery_details`, `payment_evidence`) is stored unencrypted. | Medium | Decide a retention policy and whether at-rest encryption is required (Q12). |

## 3.1 Status after the Phase 0.1 hardening (2026-11-29)

| Finding | State | Where |
| --- | --- | --- |
| D1 | Fixed - status values are declared once, validated on every order and after-sales write, and mirrored by `not valid` check constraints | `lib/maxx-status.ts`, `workflows/maxx/order-mutation.ts`, `workflows/maxx/after-sales.ts`, `Migration20261129120000` |
| D2 | Fixed - indexes on `customer_id`, `phone_number`, `(order_status, created_at)`, `(payment_status, created_at)`, `voucher_code`, `reservation_expires_at` | `Migration20261129120000` |
| D9 | Fixed - indexes on `maxx_audit_event(entity_type, entity_id)` and `(created_at)`, plus `maxx_after_sales_case(order_id)` and `(status, created_at)` | `Migration20261129120000` |
| D3, D4, D5, D7, D8, D10 | Open - blocked on client answers (`CLIENT_DECISIONS_REQUIRED.md`) or scheduled in `IMPLEMENTATION_PLAN.md` Phase 4 | |

Constraints were added as `not valid` so legacy rows cannot fail a deploy. Once the data is reviewed, extend the guarantee to history with:

```sql
alter table "maxx_order" validate constraint "CHK_maxx_order_order_status";
alter table "maxx_order" validate constraint "CHK_maxx_order_payment_status";
alter table "maxx_order" validate constraint "CHK_maxx_order_delivery_status";
alter table "maxx_after_sales_case" validate constraint "CHK_maxx_after_sales_case_status";
alter table "maxx_after_sales_case" validate constraint "CHK_maxx_after_sales_case_type";
```

## 4. Migration hygiene

- Migrations are additive and timestamp-named; never edit one that already ran - add a new migration.
- A model change must be followed by `medusa db:generate maxx`, or the column silently never appears.
- Seeds run through `src/migration-scripts/*` (executed by `medusa db:migrate`) and `src/scripts/*` (via `medusa exec`); keep them idempotent, as they currently are.

## 5. အနှစ်ချုပ် (MY)

Data ဖွဲ့စည်းပုံက ရှင်းပါတယ် - `maxx_order` ကို အဓိက ထားပြီး order တစ်ခုလုံးရဲ့ snapshot (`items_snapshot`) နဲ့ ငွေပေးချေမှု/ပို့ဆောင်မှု အခြေအနေတွေကို json column တွေမှာ သိမ်းထားပါတယ်။ `display_id` နဲ့ `idempotency_key` မှာ unique index ရှိတဲ့အတွက် order ထပ်ဖြစ်မှုကို DB အဆင့်မှာ တားဆီးထားပါတယ်။

ပြင်သင့်တာတွေ - အခြေအနေ (status) column တွေမှာ check constraint မရှိခြင်း၊ report/job တွေ သုံးတဲ့ column တွေမှာ index မရှိခြင်း၊ voucher အသုံးပြုမှုကို order တွေကို scan ဖတ်ပြီး ရေတွက်နေခြင်း၊ နဲ့ PII data တွေကို encrypt မလုပ်ထားခြင်း။ ဒါတွေကို migration အသစ်တွေ နဲ့ ဖြေရှင်းနိုင်ပါတယ်။

