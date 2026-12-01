# MaxX backend - security audit

- Date: 2026-11-29
- Scope: `apps/backend/src` (routes, middlewares, workflows, module services, subscribers, jobs), `medusa-config.ts`
- Method: static review plus `tsc`, `medusa lint`, unit tests. No dynamic scanning or penetration test was performed.

## 1. Authentication & authorisation

| Control | State | Detail |
| --- | --- | --- |
| Route authentication | Fixed this audit | Admin MaxX routes: `authenticate("user", ["session","bearer","api-key"])`. Customer routes: `authenticate("customer", ["session","bearer"])` on checkout, cancel and after-sales. Public by design: catalog, pricing, compatibility, OTP, Viber handoff, docs. |
| Staff permission groups | Implemented | `requireStaff(req, res, "ORDER"\|"PAYMENT"\|"DELIVERY"\|"ADMIN")` checks `MAXX_ADMIN_USER_IDS` and `MAXX_<GROUP>_STAFF_IDS`. |
| Customer data isolation | Implemented | Cancel and after-sales query `{ id, customer_id: auth.actor_id }`; checkout rejects a cart owned by another customer (`MAXX_CART_OWNERSHIP_MISMATCH`). |
| Phone ownership at checkout | Implemented | The order can only be placed for the phone stored on the verified customer token; a mismatched `phone_number` returns 409 `PHONE_NUMBER_NOT_VERIFIED`. |
| Storefront API key | Required | Medusa store routes need `x-publishable-api-key`; a missing key produces a publishable-key error, not a 401. |
| Admin dashboard | Medusa default | No custom admin pages exist, so no extra admin surface is exposed. |

Residual risk: staff identity is an environment allow-list, not a role model. Adding or removing staff means editing env vars and redeploying. Recommendation: move to Medusa RBAC roles when the admin UI is built (Q10).

## 2. OTP and account security

- Codes are 6 digits generated with `crypto.randomInt` (never `Math.random`) and stored only as a hash (`OTP_HASH_SECRET`).
- Per challenge: `max_attempts` 5, then `OTP_TOO_MANY_ATTEMPTS`. Per phone: 60s resend cooldown and 5 sends per hour.
- Challenges are single-use (`is_used`, `verified_at`) and superseded on resend.
- A failed verification rolls the attempt counter back, so a transport error does not lock a customer out.
- SMS providers are pluggable (`mock`, `twilio`); the mock provider must never be active in production (`OTP_PROVIDER`).

Residual risks: the send endpoint can still burn SMS credit across many numbers (caps are per phone only); there is no IP-level cap and no CAPTCHA. Recommendation: add an IP/device throttle and an alarm on send volume.

## 3. Payment integrity

- Prices are derived server-side from the cart plus tier/voucher rules; the client cannot post amounts, discounts or totals.
- Payment verification is staff-only (PAYMENT group) and every decision writes an audit event with the staff id.
- `toPublicOrder` strips `verified_by`, so the storefront never learns staff ids.
- Refunds and cancellations are audited through `runMaxxOrderMutation`.

Residual risks: proof is a URL string supplied by staff, so a careless or hostile staff account can attach an unrelated link; there is no checksum, upload validation or malware scan. Recommendation: accept uploads into object storage with type/size checks, or require a bank reference string.

## 4. Data protection

| Item | State |
| --- | --- |
| Secrets | Read from env only (`.env` never committed); `.env.template` documents new keys |
| PII in responses | Narrowed by `toPublicOrder`; the cancel route now returns the projection too |
| PII at rest | Phone, name, delivery details and payment evidence are unencrypted (D10) |
| Logging | No route logs tokens or secrets; the notification dispatcher posts event payloads only |
| SQL injection | Not applicable - all access goes through module services / Query |
| Mass assignment | Not applicable - workflows write explicit columns and routes validate each field |

Recommendation: define a retention period per table (orders, OTP challenges, audit events, payment evidence) and add a purge job.

## 5. Transport, CORS and webhooks

- CORS comes from `STORE_CORS`, `ADMIN_CORS`, `AUTH_CORS`; production values must list exact origins, never `*`.
- `JWT_SECRET` and `COOKIE_SECRET` must be strong, environment-specific values.
- The notification dispatcher posts to `MAXX_NOTIFICATION_WEBHOOK_URL` with `Authorization: Bearer ${MAXX_NOTIFICATION_WEBHOOK_TOKEN}` when set. The receiver must verify that token and treat the payload as untrusted.
- The dispatcher has no retry/outbox: a failed POST is lost. Recommendation: persist failed deliveries and retry with backoff.

## 6. Findings summary

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| S1 | Custom MaxX routes were unauthenticated | High | Fixed (middlewares + `lib/request-auth.ts`) |
| S2 | `release-expired-reservations` never released stock, so expired orders held inventory forever | High | Fixed |
| S3 | Cancellation response exposed internal order columns | Low | Fixed (`toPublicOrder`) |
| S4 | Reservation lookup used an unsupported `external_id` filter, so releases silently matched nothing | High | Fixed (`created_by` + metadata) |
| S5 | OTP send has no IP-level throttle or CAPTCHA | Medium | Open |
| S6 | Payment evidence is an unvalidated URL string | Medium | Open (Q5) |
| S7 | Staff authorisation is an env allow-list, not RBAC | Medium | Open (Q10) |
| S8 | No webhook retry/outbox for notification events | Low | Open |
| S9 | PII stored unencrypted, no retention policy | Medium | Open (Q12) |
| S10 | Status values are free text, so an unknown state can bypass guards such as "cancellable" | Low | Open (D1) |
| S11 | `GET /store/orders/:order_id/viber-handoff` is public: it confirms that an order id or display id exists and returns support settings | Low | Open - add `authenticate("customer", ...)` on `GET` once the storefront always sends a token, or restrict it to ids the caller can already see |

## 7. Checklist before production

1. Rotate `JWT_SECRET`, `COOKIE_SECRET`, `OTP_HASH_SECRET` and `MAXX_NOTIFICATION_WEBHOOK_TOKEN` to production values.
2. Set `OTP_PROVIDER=twilio` with real credentials; confirm the mock provider cannot be selected in production.
3. Set exact `STORE_CORS`/`ADMIN_CORS`/`AUTH_CORS` origins.
4. Populate `MAXX_ADMIN_USER_IDS` and the per-group lists with real staff ids; remove test accounts.
5. Enable `STOCK_RESERVATION_ENABLED=true` and set `MAXX_STOCK_LOCATION_ID`.
6. Confirm the webhook receiver validates the bearer token.
7. Schedule DB backups and the retention purge job.

## 8. အနှစ်ချုပ် (MY)

လုံခြုံရေးအနေနဲ့ အရေးကြီးဆုံး ပြဿနာ ၃ ခုကို ဒီ audit မှာ ပြင်ပြီးပါပြီ - (၁) MaxX route တွေမှာ authentication မရှိခဲ့ခြင်း (ယခု admin route တွေက staff JWT/API key၊ customer route တွေက customer JWT လိုပါတယ်)၊ (၂) သက်တမ်းကုန် order တွေရဲ့ stock ကို လွှတ်ပေးတဲ့ job က အလုပ်မလုပ်ခဲ့ခြင်း၊ (၃) reservation ရှာတဲ့ filter မှားနေလို့ stock လွှတ်တာ မအောင်မြင်ခဲ့ခြင်း။

ကျန်ရှိနေတဲ့ အန္တရာယ်တွေ - OTP ပို့တဲ့အခါ IP အလိုက် ကန့်သတ်ချက် မရှိခြင်း၊ ငွေလွှဲပြေစာကို URL အနေနဲ့ပဲ လက်ခံခြင်း၊ staff အခွင့်အရေးကို env list နဲ့ပဲ စီမံခြင်း၊ နဲ့ customer အချက်အလက်တွေကို encrypt မလုပ်ထားခြင်း။ ဒါတွေကို go-live မတိုင်ခင် ဆုံးဖြတ်ဖို့ လိုပါတယ်။

