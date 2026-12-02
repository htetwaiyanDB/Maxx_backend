import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { isMaxxStaffCancelReason } from "../../../../../../lib/maxx-admin-order-detail"
import { findOrder, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "ORDER")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!isMaxxStaffCancelReason(body.cancel_reason)) return res.status(400).json({ code: "INVALID_CANCEL_REASON" })
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (order.payment_status === "paid") return res.status(409).json({ code: "REFUND_REQUIRED_BEFORE_CANCELLATION" })
  if (["dispatched", "completed", "cancelled"].includes(order.order_status)) return res.status(409).json({ code: "ORDER_CANNOT_BE_CANCELLED" })
  const reason = String(body.cancel_reason)
  const changes = { order_status: "cancelled", cancelled_reason: reason }
  await updateOrderWithAudit(req, order, staffId, "order.cancelled", changes, reason)
  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  await eventBus.emit({ name: "maxx.order.cancelled", data: { order_id: order.id, display_id: order.display_id, reason } })
  res.json({ order: { ...order, ...changes } })
}
