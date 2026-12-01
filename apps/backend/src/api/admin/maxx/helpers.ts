import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../modules/maxx"
import { runMaxxOrderMutation } from "../../../workflows/maxx/order-mutation"

export type StaffGroup = "ORDER" | "PAYMENT" | "DELIVERY" | "ADMIN"

export function requireStaff(req: MedusaRequest, res: MedusaResponse, group: StaffGroup): string | null {
  const context = (req as unknown as { auth_context?: { actor_id?: string; actor_type?: string } }).auth_context
  const staffId = context?.actor_id
  if (!staffId || context?.actor_type !== "user") {
    res.status(401).json({ code: "STAFF_AUTH_REQUIRED" })
    return null
  }

  const admins = (process.env.MAXX_ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean)
  const staff = (process.env[`MAXX_${group}_STAFF_IDS`] ?? "").split(",").map((id) => id.trim()).filter(Boolean)
  if (!admins.includes(staffId) && !staff.includes(staffId)) {
    res.status(403).json({ code: "MAXX_STAFF_PERMISSION_DENIED" })
    return null
  }
  return staffId
}

export async function findOrder(req: MedusaRequest, id: string) {
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({ id }, { take: 1 })
  return { service, order: orders[0] }
}

export async function updateOrderWithAudit(
  req: MedusaRequest,
  order: any,
  staffId: string,
  action: string,
  changes: Record<string, unknown>,
  reason?: string
) {
  return runMaxxOrderMutation(req.scope, {
    order_id: order.id,
    staff_id: staffId,
    action,
    changes,
    reason,
  })
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
