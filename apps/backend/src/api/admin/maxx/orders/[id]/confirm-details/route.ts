import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { findOrder, isPlainObject, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "ORDER")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (body.customer_agreed !== true || typeof body.agreement_note !== "string" || !body.agreement_note.trim()) {
    return res.status(400).json({ code: "CUSTOMER_AGREEMENT_REQUIRED" })
  }
  const deliveryDetails = body.delivery_details
  if (!isPlainObject(deliveryDetails)) return res.status(400).json({ code: "DELIVERY_DETAILS_REQUIRED" })
  const deliveryFee = Number(body.delivery_fee_mmk)
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) return res.status(400).json({ code: "INVALID_DELIVERY_FEE" })

  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (!["awaiting_customer_confirmation", "pending"].includes(order.order_status)) {
    return res.status(409).json({ code: "ORDER_NOT_AWAITING_CONFIRMATION" })
  }
  if (order.delivery_preference === "direct_delivery" && (!deliveryDetails.street || !deliveryDetails.ward)) {
    return res.status(400).json({ code: "DIRECT_ADDRESS_REQUIRED" })
  }
  if (order.delivery_preference === "bus_gate" && (!deliveryDetails.transport_company_id || !deliveryDetails.bus_gate_name || !deliveryDetails.gate_branch || !deliveryDetails.receiver_name || !deliveryDetails.receiver_phone)) {
    return res.status(400).json({ code: "BUS_GATE_DETAILS_REQUIRED" })
  }

  const discount = Number(order.discount_mmk)
  const subtotal = Number(order.subtotal_mmk)
  const total = subtotal - discount + deliveryFee
  let paymentInstructions: unknown = null
  try {
    paymentInstructions = JSON.parse(process.env.MAXX_PAYMENT_INSTRUCTIONS ?? "[]")
  } catch {
    return res.status(500).json({ code: "INVALID_PAYMENT_INSTRUCTIONS_CONFIG" })
  }
  const changes = {
    delivery_details: { ...deliveryDetails, agreement_note: body.agreement_note.trim(), customer_agreed_at: new Date().toISOString() },
    delivery_fee_mmk: deliveryFee,
    total_mmk: total,
    payment_instructions: paymentInstructions,
    order_status: "awaiting_payment",
    payment_status: "payment_instructions_sent",
  }
  await updateOrderWithAudit(req, order, staffId, "order.confirm_details", changes, String(body.agreement_note))
  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  await eventBus.emit({ name: "maxx.payment.instructions_sent", data: { order_id: order.id, display_id: order.display_id, staff_id: staffId } })
  res.json({ order: { ...order, ...changes } })
}
