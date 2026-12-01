# MaxX backend - decisions required from the client

- Date: 2026-11-29
- Each question carries a recommended default so development can continue while the client reviews. Answers change code, so they are needed before the next phase starts.

## Q1. Requirement phase numbering

The audit groups requirements by area (`REQUIREMENTS_GAP_ANALYSIS.md`). Confirm the numbering against the client document so the plan, estimate and acceptance tests use the same labels.
- Recommended: send the 20-phase list as a file; the audit will be re-keyed to it.

## Q2. Duplicate active orders per phone

May one phone number hold more than one active (unpaid) order at the same time?
- A. No limit (current behaviour - only the idempotency key and the cart guard prevent duplicates)
- B. One active order per phone; a second checkout is rejected until the first is paid, cancelled or expired
- Recommended: **B**, with `MAXX_ACTIVE_ORDER_EXISTS` and a link to the existing order. Stops accidental double orders from two devices.

## Q3. Tier pricing as the source of truth

Tier prices affect MaxX order totals only when `MAXX_APPLY_TIER_PRICING=true`, while the cart still shows Medusa price-list prices.
- A. Keep the flag off (base prices only)
- B. Apply tiers at checkout (order total can be lower than the cart showed)
- C. Push tiers into Medusa price lists so cart and order always agree
- Recommended: **C** for launch; B only if the storefront states "tier price applied at checkout".

## Q4. Stock location and reservation settings

Confirm the stock location MaxX should reserve against, and the hold duration (`MAXX_STOCK_LOCATION_ID`, `STOCK_RESERVATION_ENABLED`, `STOCK_RESERVATION_TTL_MINUTES`).
- Recommended: enable reservations, set the location explicitly (never rely on "first location in the DB"), start with a 60-minute hold. Confirm whether 60 minutes is realistic for a bank transfer, or whether 120 is better.

## Q5. Payment evidence format

How is a transfer proven?
- A. URL string (current) - staff paste a link to an image
- B. Direct upload into object storage with type/size limits
- C. Mandatory bank reference number plus optional image
- Recommended: **C** - a reference number is enough to reconcile most transfers and cannot be faked by swapping a URL.

## Q6. Cancellation window

`MAXX_CANCELLABLE_ORDER_STATUSES` defaults to `pending,awaiting_customer_confirmation` and requires `payment_status=unpaid`. Should a customer also cancel within N minutes after payment, before dispatch?
- Recommended: yes, a 30-minute post-payment window handled as an audited refund request, not a silent cancel.

## Q7. Voucher rules

Confirm: can vouchers stack? Apply before or after tier prices? Limited per phone number or per customer account?
- Recommended: one voucher per order, applied to the tier-adjusted subtotal, limited per phone number (customers sign in by phone).

## Q8. Delivery fee

`delivery_fee_mmk` is always 0 today; `total_mmk = subtotal - discount`.
- A. Free delivery everywhere
- B. Township-based fee table
- C. Fee set manually by staff at confirmation
- Recommended: **B** if bus-gate and direct delivery cost differently, otherwise A. In both cases define whether the fee counts toward the voucher minimum.

## Q9. Stock consumption trigger

When does the hold become a real stock deduction?
- A. On dispatch
- B. On delivery confirmation
- C. On payment verification
- Recommended: **A** (dispatch) - the parcel leaves the warehouse at that point; a failed delivery returns stock through the after-sales flow.

## Q10. Staff roles

Authorisation is an env allow-list (`MAXX_ADMIN_USER_IDS`, `MAXX_<GROUP>_STAFF_IDS`). Do you want real roles (order clerk / payment verifier / delivery / admin) in the admin UI?
- Recommended: yes, mapping the four existing groups onto Medusa roles once the admin UI exists.

## Q11. Notification channel

The backend emits 7 events to a webhook. Who consumes them - SMS, Viber, email, an internal dashboard?
- Recommended: confirm the receiver and its token, and decide which events customers see (order created, payment verified, dispatched, arrived at gate) versus staff-only events.

## Q12. Data retention and privacy

How long should orders, payment evidence, OTP challenges and audit events be kept? Must PII be encrypted at rest?
- Recommended: orders and payment evidence 5 years (accounting), OTP challenges 30 days, audit events 2 years; add at-rest encryption only if policy requires it.

## Q13. Reporting needs

Output today is a summary endpoint plus an orders CSV. Do you need scheduled reports (daily sales, per township, per brand) and in which format?
- Recommended: keep CSV on demand; add a daily emailed summary once an email receiver exists.

## Q14. Storefront scope

`apps/storefront` is not present in this repo. Confirm whether the storefront is a separate deliverable, so the API contract (order history, vouchers, tier display) is agreed with that team.
- Recommended: publish `/docs/maxx` plus the CSV export as the contract, and confirm the two missing order-history endpoints (A6) are in scope.

## Summary table

| # | Topic | Blocks go-live? | Recommendation |
| --- | --- | --- | --- |
| Q1 | Phase numbering | No | Send the list |
| Q2 | Duplicate orders per phone | Yes (policy) | One active order per phone |
| Q3 | Tier pricing source | Yes | Push tiers into price lists |
| Q4 | Stock location / TTL | Yes | Enable, explicit location, 60 min |
| Q5 | Payment evidence | Yes | Reference number + optional upload |
| Q6 | Cancellation window | No | 30 min post-payment as refund |
| Q7 | Voucher rules | No | One voucher, per phone |
| Q8 | Delivery fee | Yes | Township table |
| Q9 | Stock consumption | Yes | On dispatch |
| Q10 | Staff roles | No | RBAC with admin UI |
| Q11 | Notification receiver | Yes | Confirm receiver + token |
| Q12 | Retention / privacy | No | 5y / 30d / 2y |
| Q13 | Reporting | No | CSV now, daily email later |
| Q14 | Storefront scope | No | Contract via OpenAPI |

## အနှစ်ချုပ် (MY)

ဒီစာရွက်စာတမ်းမှာ client ဆုံးဖြတ်ဖို့ လိုအပ်တဲ့ ကိစ္စ ၁၄ ခု ပါဝင်ပါတယ်။ အရေးကြီးဆုံး ၆ ခုက go-live ကို တိုက်ရိုက် သက်ရောက်ပါတယ် - ဖုန်းနံပါတ်တစ်ခုမှာ active order ဘယ်နှစ်ခု ခွင့်ပြုမလဲ (Q2)၊ tier စျေးနှုန်းကို ဘယ်နေရာက အဓိကထားမလဲ (Q3)၊ stock location နဲ့ ကိုင်ထားချိန် (Q4)၊ ငွေလွှဲပြေစာ ပုံစံ (Q5)၊ ပို့ခ သတ်မှတ်ပုံ (Q8)၊ ပစ္စည်းပို့ပြီးချိန် stock လျော့မလား (Q9) နဲ့ notification လက်ခံမယ့် စနစ် (Q11)။

