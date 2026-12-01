import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  buildPhoneLookupCandidates,
  MAXX_TIMELINE_EVENT_LIMIT,
  toTrackedOrder,
} from "../../../../../lib/maxx-customer-view"
import { MAXX_MODULE } from "../../../../../modules/maxx"

/**
 * Public order tracking (B3, "Tracking privacy" in requirement section 7).
 *
 * The order number plus the phone number used at checkout are the only
 * credentials, so a wrong number and an unknown order both answer the same 404 and
 * the payload is reduced to `toTrackedOrder` (masked phone, region/township only).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, unknown>
  const displayId = typeof body.display_id === "string" ? body.display_id.trim().toUpperCase() : ""
  const phoneInput = typeof body.phone_number === "string" ? body.phone_number.trim() : ""
  if (!displayId || !phoneInput) return res.status(400).json({ code: "DISPLAY_ID_AND_PHONE_REQUIRED" })

  const service = req.scope.resolve(MAXX_MODULE)
  let normalizedPhone: string
  try {
    normalizedPhone = await service.normalizePhone(phoneInput)
  } catch {
    return res.status(400).json({ code: "INVALID_PHONE_NUMBER" })
  }

  // Orders store the E.164 form, but the form is typed by hand: try the
  // normalised value first and then the other renderings of the same number.
  const phoneNumbers = [...new Set([normalizedPhone, ...buildPhoneLookupCandidates(phoneInput)])]
  const orders = await service.listMaxxOrders(
    { display_id: displayId, phone_number: phoneNumbers },
    { take: 1 }
  )
  const order = orders[0]
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })

  const auditEvents = await service.listMaxxAuditEvents(
    { entity_type: "maxx_order", entity_id: order.id },
    { take: MAXX_TIMELINE_EVENT_LIMIT, order: { created_at: "ASC" } }
  )

  res.json({ order: toTrackedOrder(order, auditEvents) })
}
