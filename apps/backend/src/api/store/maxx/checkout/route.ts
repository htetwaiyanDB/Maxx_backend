import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { getAuthContext } from "../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { assertIdempotencyKey, toPublicOrder } from "../../../../modules/maxx/checkout"
import { runCreateMaxxOrder } from "../../../../workflows/maxx/create-order"

const IDEMPOTENCY_HEADER = "x-idempotency-key"

const STATUS_BY_ERROR_TYPE: Record<string, number> = {
  invalid_data: 400,
  unauthorized: 401,
  payment_required: 402,
  not_found: 404,
  not_allowed: 409,
  conflict: 409,
  duplicate_error: 409,
}

/**
 * The MaxX store routes answer with a stable `code` the storefront can switch on,
 * so framework errors are translated here instead of being rendered by the
 * default error handler.
 */
function respondWithError(res: MedusaResponse, error: unknown) {
  if (error instanceof MedusaError) {
    const status = STATUS_BY_ERROR_TYPE[error.type] ?? 400
    return res.status(status).json({ code: error.message, type: error.type })
  }
  throw error
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const auth = getAuthContext(req)
  if (auth?.actor_type !== "customer" || !auth.actor_id) {
    return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const service = req.scope.resolve(MAXX_MODULE)

  const claimedPhone = auth.user_metadata?.phone_number
  if (typeof claimedPhone !== "string" || !claimedPhone.trim()) {
    return res.status(409).json({ code: "PHONE_VERIFICATION_REQUIRED" })
  }

  const headerKey = req.headers[IDEMPOTENCY_HEADER]
  const rawKey = typeof headerKey === "string" && headerKey.trim() ? headerKey : body.idempotency_key
  let idempotencyKey: string
  try {
    idempotencyKey = assertIdempotencyKey(rawKey)
  } catch {
    return res.status(400).json({ code: "MAXX_INVALID_IDEMPOTENCY_KEY" })
  }

  let phoneNumber: string
  try {
    const verifiedPhone = await service.normalizePhone(claimedPhone)
    phoneNumber = verifiedPhone
    if (body.phone_number !== undefined && body.phone_number !== null) {
      const submitted = await service.normalizePhone(String(body.phone_number))
      if (submitted !== verifiedPhone) {
        return res.status(409).json({
          code: "PHONE_NUMBER_NOT_VERIFIED",
          message: "The order can only be placed for the SMS-verified number.",
        })
      }
    }
  } catch (error) {
    return respondWithError(res, error)
  }

  try {
    const { result } = await runCreateMaxxOrder(req.scope, {
      cart_id: body.cart_id,
      idempotency_key: idempotencyKey,
      customer_id: auth.actor_id,
      customer_name: body.customer_name,
      phone_number: phoneNumber,
      region: body.region,
      township: body.township,
      delivery_preference: body.delivery_preference,
      transport_gate_id: body.transport_gate_id,
      voucher_code: body.voucher_code,
      note: body.note,
    })

    res.status(result.created ? 201 : 200).json({
      order: toPublicOrder(result.order),
      replayed: result.replayed,
    })
  } catch (error) {
    respondWithError(res, error)
  }
}
