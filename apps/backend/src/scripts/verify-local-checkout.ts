import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { readFileSync, unlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { MAXX_MODULE } from "../modules/maxx"

const statePath = join(process.cwd(), ".local-config", "checkout-test-state.json")
const base = "http://localhost:9000"

type State = { cart_id: string; challenge_id: string; region_id: string }

export default async function verifyLocalCheckout({ container }: ExecArgs) {
  const phone = process.env.MAXX_TEST_PHONE
  if (!phone) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "MAXX_TEST_PHONE is required")
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: regions } = await query.graph({ entity: "region", fields: ["id"], filters: { currency_code: "mmk" } })
  const regionId = regions[0]?.id
  if (!regionId) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No MMK region")
  const keys = await container.resolve(Modules.API_KEY).listApiKeys({ type: "publishable" }, { take: 100 })
  for (const key of keys.filter((entry) => entry.token && !entry.revoked_at)) {
    const request = async (method: string, path: string, body?: unknown, token?: string, idempotencyKey?: string) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { "content-type": "application/json", "x-publishable-api-key": key.token,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(idempotencyKey ? { "x-idempotency-key": idempotencyKey } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, body: await response.json() as any }
    }
    const catalog = await request("GET", `/store/maxx/catalog?region_id=${regionId}&in_stock=true&limit=100`)
    if (catalog.status !== 200) continue

    if (process.env.MAXX_TEST_PHASE === "prepare") {
      const variant = catalog.body.products.flatMap((product: any) => product.variants ?? [])
        .find((item: any) => typeof item.calculated_price?.calculated_amount === "number" &&
          item.calculated_price.calculated_amount > 0)
      if (!variant) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No priced, in-stock variant")
      const created = await request("POST", "/store/carts", { region_id: regionId })
      if (created.status !== 200 && created.status !== 201) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Cart creation HTTP ${created.status}: ${JSON.stringify(created.body)}`)
      const cartId = created.body.cart.id
      const added = await request("POST", `/store/carts/${cartId}/line-items`, { variant_id: variant.id, quantity: 1 })
      if (added.status !== 200 && added.status !== 201) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Add item HTTP ${added.status}: ${JSON.stringify(added.body)}`)
      const sent = await request("POST", "/store/maxx/auth/otp/send", { phone })
      if (sent.status !== 201) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `OTP send HTTP ${sent.status}: ${JSON.stringify(sent.body)}`)
      writeFileSync(statePath, JSON.stringify({ cart_id: cartId,
        challenge_id: sent.body.challenge.id, region_id: regionId } satisfies State), { mode: 0o600 })
      console.log(JSON.stringify({ cart_created: true, line_item_added: true, otp_sent: true,
        otp_expires_in_seconds: sent.body.expires_in_seconds }))
      return
    }

    if (process.env.MAXX_TEST_PHASE === "complete") {
      const code = process.env.MAXX_TEST_OTP_CODE
      if (!code) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "MAXX_TEST_OTP_CODE is required")
      const state = JSON.parse(readFileSync(statePath, "utf8")) as State
      if (!state.challenge_id) {
        const [challenge] = await container.resolve(MAXX_MODULE).listOtpChallenges(
          { phone_number: phone }, { take: 1, order: { created_at: "DESC" } }
        )
        if (!challenge) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No OTP challenge for test phone")
        state.challenge_id = challenge.id
      }
      const verified = await request("POST", "/store/maxx/auth/otp/verify", {
        challenge_id: state.challenge_id, phone, code, cart_id: state.cart_id,
      })
      if (verified.status !== 200) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `OTP verify HTTP ${verified.status}: ${JSON.stringify(verified.body)}`)
      const token = verified.body.token
      if (!token) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "OTP verification returned no customer token")
      const cart = await request("GET", `/store/carts/${state.cart_id}`, undefined, token)
      const transferred = verified.body.cart_transferred === true && cart.body.cart?.customer_id === verified.body.customer_id
      const idempotencyKey = `maxx-local-${state.cart_id}`
      const payload = { cart_id: state.cart_id, customer_name: "Local Test Customer", phone_number: phone,
        region: "Yangon", township: "Hlaing", delivery_preference: "consult" }
      const first = await request("POST", "/store/maxx/checkout", payload, token, idempotencyKey)
      if (first.status !== 201) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `Checkout HTTP ${first.status}: ${JSON.stringify(first.body)}`)
      const replay = await request("POST", "/store/maxx/checkout", payload, token, idempotencyKey)
      const retrieved = await request("GET", `/store/maxx/orders/${first.body.order.id}`, undefined, token)
      const result = { otp_verified: verified.body.verified === true, cart_transferred: transferred,
        first_status: first.status, replay_status: replay.status, replayed: replay.body.replayed,
        same_order: replay.body.order?.id === first.body.order.id,
        retrieval_status: retrieved.status, retrieved_same_order: retrieved.body.order?.id === first.body.order.id }
      console.log(JSON.stringify(result))
      if (!Object.values(result).every((value) => value === true || value === 200 || value === 201)) {
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Checkout verification failed")
      }
      unlinkSync(statePath)
      return
    }
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "MAXX_TEST_PHASE must be prepare or complete")
  }
  throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No publishable key could read the local catalog")
}
