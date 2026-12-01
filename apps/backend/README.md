<p align="center">
  <a href="https://www.medusajs.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://user-images.githubusercontent.com/59018053/229103275-b5e482bb-4601-46e6-8142-244f531cebdb.svg">
    <source media="(prefers-color-scheme: light)" srcset="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    <img alt="Medusa logo" src="https://user-images.githubusercontent.com/59018053/229103726-e5b529a3-9b3f-4970-8a1f-c6af37f087bf.svg">
    </picture>
  </a>
</p>
<h1 align="center">
  Medusa
</h1>

<h4 align="center">
  <a href="https://docs.medusajs.com">Documentation</a> |
  <a href="https://www.medusajs.com">Website</a>
</h4>

<p align="center">
  Building blocks for digital commerce
</p>
<p align="center">
  <a href="https://github.com/medusajs/medusa/blob/master/CONTRIBUTING.md">
    <img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat" alt="PRs welcome!" />
  </a>
    <a href="https://www.producthunt.com/posts/medusa"><img src="https://img.shields.io/badge/Product%20Hunt-%231%20Product%20of%20the%20Day-%23DA552E" alt="Product Hunt"></a>
  <a href="https://discord.gg/xpCwq3Kfn8">
    <img src="https://img.shields.io/badge/chat-on%20discord-7289DA.svg" alt="Discord Chat" />
  </a>
  <a href="https://twitter.com/intent/follow?screen_name=medusajs">
    <img src="https://img.shields.io/twitter/follow/medusajs.svg?label=Follow%20@medusajs" alt="Follow @medusajs" />
  </a>
</p>

## Compatibility

This starter is compatible with versions >= 2 of `@medusajs/medusa`. 

## Getting Started

Visit the [Quickstart Guide](https://docs.medusajs.com/learn/installation) to set up a server.

Visit the [Docs](https://docs.medusajs.com/learn/installation#get-started) to learn more about our system requirements.

## Email

Set `SENDGRID_API_KEY` and a verified sender address in `SENDGRID_FROM` to enable Medusa's SendGrid email notification provider. The provider is disabled until both values are set.

## SMS OTP

Phone sign-in codes are delivered by one of three providers. With `mock` and `smspoh` they are generated and checked by this backend: `POST /store/maxx/auth/otp/send` hashes a code into `maxx_otp_challenge` and `POST /store/maxx/auth/otp/verify` compares it. `OTP_PROVIDER` picks the delivery channel:

- `mock` (default): nothing is sent and nothing is charged; the code is printed to the backend terminal as `[MOCK OTP] ...`. Read the newest one at any time with `npm run otp:last`, or follow new codes with `npm run otp:watch`.
- `smspoh`: a real SMS through the [SMSPoh v3 REST API](https://smspoh.com/developers/restful-sms-api-specification), the Myanmar gateway. Set `SMSPOH_API_KEY`, `SMSPOH_API_SECRET` and `SMSPOH_SENDER_ID`; the credential is created in the SMSPoh dashboard under Accounts & Security > API Credentials (v3 keys only). Codes are still generated and verified here, so the Verify product is not needed in this mode. The sender id has to be approved on the account: a Free/unverified account only has the demo ids (`SMSPohTest`, `SMSPoh Demo`) and SMSPoh rewrites their body to `This is a test message from SMSPoh`, so an unapproved or demo sender never delivers the code - request a real sender id (dashboard > Sender ID) and verify/top up the account first. An unapproved sender is reported inside an HTTP 200 as `{ "messages": [ { "status": false, "message": "Invalid Sender ID" } ] }`, which the provider turns into `SMS_OTP_NOT_CONFIGURED` instead of pretending the SMS went out.
- `smspoh-verify`: the [SMSPoh Verify (OTP) API](https://smspoh.com/developers/verify-api) instead of the send API. SMSPoh generates the digits, sends them, and checks them when a code is posted back, so the challenge stores only the gateway `requestId` (in `maxx_otp_challenge.metadata`) and no hash. This is the only mode that puts a usable code on a handset while the account is still Free/unverified - the send API throws the body away, Verify keeps working - at the cost of SMSPoh owning the code and fixing the text (`Your Test OTP is 123456` plus the demo footer; `template` and `SMSPOH_BRAND` are ignored on the demo plan). Switch back to `smspoh` once a branded sender id is approved.


`mock` is refused when `NODE_ENV=production`. Outside production a delivered code is also echoed to the terminal and to the gitignored `apps/backend/.otp/last-code.txt`, so a local login stays testable even with a real provider configured; `smspoh-verify` is the exception, because the gateway keeps the digits, so its log line carries the gateway request id instead. Sending is throttled per phone number and purpose (one code every 60 seconds, at most 5 per hour, 5 verification attempts per challenge).

A verified `login` or `account_recovery` challenge signs the customer in: `POST /store/maxx/auth/otp/verify` creates the customer and its `phoneotp` auth identity on first sign-in and answers with `token` (a customer JWT) plus `token_type: "Bearer"`. Send it as `Authorization: Bearer <token>` to authenticated store routes such as `GET /store/customers/me`. A `guest_order` challenge only proves the number and returns `token: null`. Passing `cart_id` to the verify call hands that guest cart to the customer (`cart_transferred` reports the result); a stale or completed cart never fails the sign-in.

There is no email OTP flow. Email is only used by Medusa's notification provider configured above, and the `emailpass` provider remains available for customers created that way. A verified phone links to an existing account only when the verify call includes that account's `email`.

## What is Medusa

Medusa is a set of commerce modules and tools that allow you to build rich, reliable, and performant commerce applications without reinventing core commerce logic. The modules can be customized and used to build advanced ecommerce stores, marketplaces, or any product that needs foundational commerce primitives. All modules are open-source and freely available on npm.

Learn more about [Medusa’s architecture](https://docs.medusajs.com/learn/introduction/architecture) and [commerce modules](https://docs.medusajs.com/learn/fundamentals/modules/commerce-modules) in the Docs.

## Community & Contributions

The community and core team are available in [GitHub Discussions](https://github.com/medusajs/medusa/discussions), where you can ask for support, discuss roadmap, and share ideas.

Join our [Discord server](https://discord.com/invite/medusajs) to meet other community members.

## Other channels

- [GitHub Issues](https://github.com/medusajs/medusa/issues)
- [Twitter](https://twitter.com/medusajs)
- [LinkedIn](https://www.linkedin.com/company/medusajs)
- [Medusa Blog](https://medusajs.com/blog/)
