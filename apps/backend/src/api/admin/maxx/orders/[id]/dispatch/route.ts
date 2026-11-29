import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { findOrder, isPlainObject, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "DELIVERY")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!isPlainObject(body.dispatch_details)) return res.status(400).json({ code: "DISPATCH_DETAILS_REQUIRED" })
  const details = body.dispatch_details
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (order.payment_status !== "paid") return res.status(409).json({ code: "PAYMENT_REQUIRED_BEFORE_DISPATCH" })
  if (order.delivery_status !== "ready_for_dispatch") return res.status(409).json({ code: "ORDER_NOT_READY_FOR_DISPATCH" })
  if (order.delivery_preference === "bus_gate" && (!details.transport_company_id || !details.bus_gate_name || !details.gate_branch || !details.receiver_name || !details.receiver_phone || !details.consignment_reference || !details.consignment_receipt_image_url)) {
    return res.status(400).json({ code: "BUS_GATE_CONSIGNMENT_DETAILS_REQUIRED" })
  }
  if (order.delivery_preference === "direct_delivery" && (!details.courier_or_rider_name || !details.tracking_reference)) {
    return res.status(400).json({ code: "DIRECT_DELIVERY_TRACKING_REQUIRED" })
  }
  const dispatchDetails = { ...details, dispatched_at: new Date().toISOString(), dispatched_by_staff_id: staffId }
  const changes = { dispatch_details: dispatchDetails, order_status: "dispatched", delivery_status: "dispatched" }
  await updateOrderWithAudit(req, order, staffId, "order.dispatched", changes)
  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  await eventBus.emit({ name: "maxx.order.dispatched", data: { order_id: order.id, display_id: order.display_id, staff_id: staffId } })
  res.json({ order: { ...order, ...changes } })
}
