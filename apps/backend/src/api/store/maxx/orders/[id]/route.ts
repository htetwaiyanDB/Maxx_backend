import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_TIMELINE_EVENT_LIMIT, toCustomerOrderDetail } from "../../../../../lib/maxx-customer-view"
import { requireCustomerId } from "../../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../../modules/maxx"

/** Generated order ids are prefixed (`maxx_order_...`), display ids start `MAXX-`. */
const DISPLAY_ID_PATTERN = /^MAXX-/i

/**
 * Order detail (B2). `:id` accepts either the internal id or the order number the
 * customer saved before opening Viber. An order that belongs to another customer
 * answers 404, identical to a missing one, so the route cannot be used to probe
 * which order numbers exist.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })

  const identifier = String(req.params.id ?? "").trim()
  if (!identifier) return res.status(400).json({ code: "ORDER_ID_REQUIRED" })

  const service = req.scope.resolve(MAXX_MODULE)
  const [byId] = await service.listMaxxOrders({ id: identifier, customer_id: customerId }, { take: 1 })
  const order =
    byId ??
    (DISPLAY_ID_PATTERN.test(identifier)
      ? (
          await service.listMaxxOrders(
            { display_id: identifier.toUpperCase(), customer_id: customerId },
            { take: 1 }
          )
        )[0]
      : undefined)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })

  const auditEvents = await service.listMaxxAuditEvents(
    { entity_type: "maxx_order", entity_id: order.id },
    { take: MAXX_TIMELINE_EVENT_LIMIT, order: { created_at: "ASC" } }
  )

  res.json({ order: toCustomerOrderDetail(order, auditEvents) })
}
