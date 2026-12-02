import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  readStaffPaymentMethods,
  staffActionOptions,
  toStaffOrderDetail,
  toStaffTimeline,
} from "../../../../../lib/maxx-admin-order-detail"
import { MAXX_TIMELINE_EVENT_LIMIT } from "../../../../../lib/maxx-customer-view"
import { findOrder, requireStaff } from "../../helpers"

/**
 * One MaxX order, for the dashboard's order detail screen.
 *
 * The action routes (`verify-payment`, `dispatch`, ...) already existed, but a
 * screen can only offer them by rendering the row they act on: the list endpoint
 * returns a trimmed projection without the JSON columns and without the audit
 * trail. This route answers the full staff view plus the actions that are legal
 * right now, so the buttons cannot disagree with the guards in those routes.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ORDER")) return

  const { service, order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })

  // Newest first: the detail screen shows the last thing that happened at the top.
  const events = await service.listMaxxAuditEvents(
    { entity_type: "maxx_order", entity_id: order.id },
    { take: MAXX_TIMELINE_EVENT_LIMIT, order: { created_at: "DESC" } }
  )
  const paymentMethods = readStaffPaymentMethods(process.env.MAXX_PAYMENT_INSTRUCTIONS)

  res.json({
    order: toStaffOrderDetail(order as unknown as Record<string, unknown>),
    timeline: toStaffTimeline(events),
    options: staffActionOptions(),
    payment_methods: paymentMethods.methods,
    payment_methods_error: paymentMethods.error,
  })
}
