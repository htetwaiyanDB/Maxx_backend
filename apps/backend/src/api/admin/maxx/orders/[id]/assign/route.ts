import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { findOrder, requireStaff, updateOrderWithAudit } from "../../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const actorId = requireStaff(req, res)
  if (!actorId) return
  const staffId = (req.body as { staff_id?: unknown } | undefined)?.staff_id
  if (staffId !== null && (typeof staffId !== "string" || !/^user_[A-Za-z0-9]+$/.test(staffId))) {
    return res.status(400).json({ code: "INVALID_STAFF_ID" })
  }
  if (staffId) {
    const users = await req.scope.resolve(Modules.USER).listUsers({ id: staffId }, { take: 1, select: ["id"] })
    if (!users.length) return res.status(404).json({ code: "STAFF_NOT_FOUND" })
  }
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const updated = await updateOrderWithAudit(req, order, actorId, "order.assigned", { assigned_staff_id: staffId }, "staff assignment")
  res.json({ order: updated.result })
}
