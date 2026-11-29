import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../../modules/maxx"
import { requireStaff } from "../../../helpers"
import { resolveMaxxAfterSalesCaseWorkflow } from "../../../../../../workflows/maxx/after-sales"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "ORDER")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (body.decision !== "approve" && body.decision !== "reject") return res.status(400).json({ code: "INVALID_CASE_DECISION" })
  const service = req.scope.resolve(MAXX_MODULE)
  const cases = await service.listAfterSalesCases({ id: req.params.id }, { take: 1 })
  const existing = cases[0]
  if (!existing) return res.status(404).json({ code: "AFTER_SALES_CASE_NOT_FOUND" })
  if (existing.status !== "open") return res.status(409).json({ code: "CASE_ALREADY_RESOLVED" })
  const resolution = {
    decision: body.decision,
    note: typeof body.note === "string" ? body.note : null,
    restock_requested: body.restock === true,
    refund_amount_mmk: body.refund_amount_mmk ?? null,
    refund_method: body.refund_method ?? null,
    refund_reference: body.refund_reference ?? null,
    refunded_by_staff_id: staffId,
    resolved_at: new Date().toISOString(),
  }
  const refundAmount = Number(body.refund_amount_mmk ?? 0)
  if (!Number.isFinite(refundAmount) || refundAmount < 0) return res.status(400).json({ code: "INVALID_REFUND_AMOUNT" })
  if (body.decision === "approve" && refundAmount > 0) {
    const orders = await service.listMaxxOrders({ id: existing.order_id }, { take: 1 })
    const order = orders[0]
    if (!order || order.payment_status !== "paid" || refundAmount > Number(order.total_mmk)) {
      return res.status(409).json({ code: "REFUND_NOT_ALLOWED" })
    }
  }
  const { result: updated } = await resolveMaxxAfterSalesCaseWorkflow(req.scope).run({
    input: {
      case_id: existing.id,
      staff_id: staffId,
      status: body.decision === "approve" ? "approved" : "rejected",
      resolution,
      ...(body.decision === "approve" && refundAmount > 0 ? { refund_order_id: existing.order_id, refund_amount_mmk: refundAmount } : {}),
    },
  })
  res.json({ after_sales_case: updated })
}
