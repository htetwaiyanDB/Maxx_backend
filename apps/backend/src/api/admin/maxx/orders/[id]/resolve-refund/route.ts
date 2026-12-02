import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isMaxxStaffRefundDecision } from "../../../../../../lib/maxx-admin-order-detail"
import { MAXX_MODULE } from "../../../../../../modules/maxx"
import { requireStaff } from "../../../helpers"
import { runMaxxOrderMutation } from "../../../../../../workflows/maxx/order-mutation"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "PAYMENT")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!isMaxxStaffRefundDecision(body.decision)) {
    return res.status(400).json({ code: "INVALID_REFUND_DECISION" })
  }
  const refundAmount = Number(body.refund_amount_mmk)
  if (!Number.isFinite(refundAmount) || refundAmount <= 0 || typeof body.refund_method !== "string") {
    return res.status(400).json({ code: "INVALID_REFUND_DETAILS" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({ id: req.params.id }, { take: 1 })
  const order = orders[0]
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  if (order.payment_status !== "refund_pending") return res.status(409).json({ code: "REFUND_NOT_PENDING" })
  const prior = order.payment_verification ?? {}
  if (refundAmount !== Number(prior.refund_requested_amount_mmk)) {
    return res.status(409).json({ code: "REFUND_AMOUNT_MISMATCH", requested_amount_mmk: prior.refund_requested_amount_mmk })
  }
  const changes = {
    payment_status: body.decision === "refunded" ? "refunded" : "paid",
    payment_verification: {
      ...prior,
      refund_decision: body.decision,
      refund_amount_mmk: refundAmount,
      refund_method: body.refund_method ?? null,
      refund_reference: body.refund_reference ?? null,
      refunded_by_staff_id: staffId,
      refunded_at: new Date().toISOString(),
      refund_reason: body.refund_reason ?? null,
    },
  }
  await runMaxxOrderMutation(req.scope, {
    order_id: order.id,
    staff_id: staffId,
    action: `payment.${body.decision}`,
    changes,
  })
  res.json({ order: { ...order, ...changes } })
}
