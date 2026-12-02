import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isMaxxStaffFulfillmentStage } from "../../../../../../lib/maxx-admin-order-detail"
import { findOrder, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "DELIVERY")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  const stage = body.stage
  if (!isMaxxStaffFulfillmentStage(stage)) return res.status(400).json({ code: "INVALID_FULFILLMENT_STAGE" })
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (order.payment_status !== "paid") {
    return res.status(409).json({ code: "PAYMENT_REQUIRED_BEFORE_FULFILLMENT" })
  }
  if (stage === "preparing" && order.order_status !== "confirmed") {
    return res.status(409).json({ code: "ORDER_MUST_BE_CONFIRMED_BEFORE_PREPARING" })
  }
  if (stage === "packed" && order.order_status !== "preparing") {
    return res.status(409).json({ code: "ORDER_MUST_BE_PREPARING_BEFORE_PACKING" })
  }
  const nextStatus = stage === "preparing" ? "preparing" : "packed"
  const changes = {
    order_status: nextStatus,
    delivery_status: stage === "packed" ? "ready_for_dispatch" : order.delivery_status,
  }
  await updateOrderWithAudit(req, order, staffId, `order.${stage}`, changes)
  res.json({ order: { ...order, ...changes } })
}
