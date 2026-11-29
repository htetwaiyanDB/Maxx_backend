import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { findOrder, isPlainObject, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res, "PAYMENT")
  if (!staffId) return
  const body = req.body as Record<string, unknown>
  if (!Array.isArray(body.media) || body.media.length < 1 || body.media.some((item) => typeof item !== "string")) {
    return res.status(400).json({ code: "PAYMENT_EVIDENCE_REQUIRED" })
  }
  const claimedAmount = Number(body.claimed_amount_mmk)
  if (!Number.isFinite(claimedAmount) || claimedAmount <= 0) return res.status(400).json({ code: "INVALID_CLAIMED_AMOUNT" })
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const evidence = [...(Array.isArray(order.payment_evidence) ? order.payment_evidence : []), {
    media: body.media,
    claimed_amount_mmk: claimedAmount,
    payer_note: typeof body.payer_note === "string" ? body.payer_note : null,
    submitted_at: new Date().toISOString(),
    submitted_by_staff_id: staffId,
  }]
  const changes = { payment_evidence: evidence, payment_status: "verification_pending" }
  await updateOrderWithAudit(req, order, staffId, "payment.proof_submitted", changes)
  res.json({ order: { ...order, ...changes } })
}
