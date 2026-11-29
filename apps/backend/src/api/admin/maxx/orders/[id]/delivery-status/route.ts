import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { findOrder, isPlainObject, requireStaff, updateOrderWithAudit } from "../../../helpers"

const allowedStatuses = ["in_transit", "arrived_at_gate", "ready_for_collection", "delivered", "delivered_collected", "failed", "completed"]

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "DELIVERY")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!allowedStatuses.includes(String(body.delivery_status))) return res.status(400).json({ code: "INVALID_DELIVERY_STATUS" })
  if (body.details !== undefined && !isPlainObject(body.details)) return res.status(400).json({ code: "INVALID_DELIVERY_DETAILS" })
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (!["dispatched", "in_transit", "arrived_at_gate", "ready_for_collection", "failed"].includes(order.delivery_status)) {
    return res.status(409).json({ code: "ORDER_NOT_DISPATCHED" })
  }
  const status = String(body.delivery_status)
  const tracking = { ...(order.delivery_tracking ?? {}), ...(body.details as Record<string, unknown> | undefined), delivery_status: status, updated_at: new Date().toISOString(), updated_by_staff_id: staffId }
  const changes = {
    delivery_tracking: tracking,
    delivery_status: status,
    ...(status === "completed" || status === "delivered" || status === "delivered_collected" ? { order_status: "completed" } : {}),
  }
  await updateOrderWithAudit(req, order, staffId, `delivery.${status}`, changes)
  if (status === "arrived_at_gate") {
    const eventBus = req.scope.resolve(Modules.EVENT_BUS)
    await eventBus.emit({ name: "maxx.delivery.arrived_at_gate", data: { order_id: order.id, display_id: order.display_id, staff_id: staffId } })
  }
  res.json({ order: { ...order, ...changes } })
}
