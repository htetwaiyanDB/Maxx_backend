import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { isMaxxStaffPaymentDecision } from "../../../../../../lib/maxx-admin-order-detail"
import { findOrder, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "PAYMENT")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!isMaxxStaffPaymentDecision(body.decision)) return res.status(400).json({ code: "INVALID_PAYMENT_DECISION" })
  const amount = Number(body.received_amount_mmk)
  if (!Number.isFinite(amount) || amount < 0 || typeof body.payment_method_id !== "string") {
    return res.status(400).json({ code: "INVALID_PAYMENT_VERIFICATION" })
  }
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const expected = Number(order.total_mmk)
  if (body.decision === "approve" && amount !== expected) {
    return res.status(409).json({ code: "PAYMENT_AMOUNT_MISMATCH", expected_amount_mmk: expected })
  }

  const approved = body.decision === "approve"
  const verification = {
    decision: body.decision,
    received_amount_mmk: amount,
    payment_method_id: body.payment_method_id,
    transaction_reference: typeof body.transaction_reference === "string" ? body.transaction_reference : null,
    paid_at: typeof body.paid_at === "string" ? body.paid_at : null,
    verification_note: typeof body.verification_note === "string" ? body.verification_note : null,
    verified_by_staff_id: staffId,
    verified_at: new Date().toISOString(),
  }
  const changes = {
    payment_verification: verification,
    payment_status: approved ? "paid" : body.decision === "reject" ? "payment_rejected" : "verification_pending",
    ...(approved && order.order_status === "awaiting_payment" ? { order_status: "confirmed", confirmed_at: new Date() } : {}),
  }
  await updateOrderWithAudit(req, order, staffId, "payment.verified", changes, String(body.decision))
  const eventBus = req.scope.resolve(Modules.EVENT_BUS)
  if (approved) {
    await eventBus.emit({ name: "maxx.order.payment_verified", data: { order_id: order.id, display_id: order.display_id, staff_id: staffId } })
    if (order.order_status === "awaiting_payment") {
      await eventBus.emit({ name: "maxx.order.confirmed", data: { order_id: order.id, display_id: order.display_id, staff_id: staffId } })
    }
  }
  res.json({ order: { ...order, ...changes } })
}
