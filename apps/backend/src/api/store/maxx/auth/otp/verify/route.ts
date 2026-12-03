import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { isOtpPurpose, OTP_PURPOSES } from "../../../../../../modules/maxx/otp"
import { mergeGuestCartWorkflow } from "../../../../../../workflows/maxx/merge-guest-cart"
import { verifyPhoneOtpWorkflow } from "../../../../../../workflows/maxx/verify-phone-otp"

const OTP_CODE_PATTERN = /^\d{4,10}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

async function mergeGuestCart(req: MedusaRequest, cartId: string, customerId: string): Promise<{ transferred: boolean }> {
  try {
    const { result } = await mergeGuestCartWorkflow(req.scope).run({ input: { cart_id: cartId, customer_id: customerId } })
    return { transferred: result.transferred }
  } catch (error) {
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(
        `Could not merge cart ${cartId} into customer ${customerId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      )
    return { transferred: false }
  }
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, unknown>

  if (typeof body.challenge_id !== "string" || body.challenge_id.trim().length === 0) {
    return res.status(400).json({ code: "OTP_CHALLENGE_ID_REQUIRED", message: "challenge_id is required" })
  }

  if (typeof body.phone !== "string" || body.phone.trim().length === 0) {
    return res.status(400).json({ code: "INVALID_PHONE_NUMBER", message: "phone is required" })
  }

  const code = typeof body.code === "string" ? body.code.trim() : ""
  if (!OTP_CODE_PATTERN.test(code)) {
    return res.status(400).json({ code: "INVALID_OTP_CODE", message: "code must be a 4 to 10 digit SMS code" })
  }

  const purpose = body.purpose === undefined || body.purpose === null ? undefined : body.purpose
  if (purpose !== undefined && !isOtpPurpose(purpose)) {
    return res.status(400).json({
      code: "INVALID_OTP_PURPOSE",
      message: `purpose must be one of: ${OTP_PURPOSES.join(", ")}`,
    })
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : null
  if (email && (!EMAIL_PATTERN.test(email) || email.length > 254)) {
    return res.status(400).json({ code: "INVALID_EMAIL", message: "email must be a valid email address" })
  }
  const name = typeof body.name === "string" ? body.name.trim() : null
  if (name && name.length > 200) {
    return res.status(400).json({ code: "INVALID_NAME", message: "name must be at most 200 characters" })
  }

  const cartId = typeof body.cart_id === "string" ? body.cart_id.trim() : null
  if (cartId !== null && cartId.length === 0) {
    return res.status(400).json({ code: "INVALID_CART_ID", message: "cart_id must be a cart ID" })
  }

  const { result } = await verifyPhoneOtpWorkflow(req.scope).run({
    input: {
      challenge_id: body.challenge_id.trim(),
      phone: body.phone,
      code,
      purpose,
      email,
      name,
    },
  })

  const cartMerge =
    cartId && result.customer_id ? await mergeGuestCart(req, cartId, result.customer_id) : null

  res.json({
    verified: true,
    challenge: {
      challenge_id: result.challenge_id,
      phone_number: result.phone_number,
      purpose: result.purpose,
      verified_at: result.verified_at,
    },
    customer_id: result.customer_id,
    token: result.token,
    token_type: result.token ? "Bearer" : null,
    cart_transferred: cartMerge?.transferred ?? null,
  })
}
