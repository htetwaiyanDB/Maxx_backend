import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { runMaxxOrderMutation } from "../../../../../workflows/maxx/order-mutation"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const auth = req.auth_context as { actor_id?: string; actor_type?: string } | undefined
  if (auth?.actor_type !== "customer" || !auth.actor_id) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({ id: req.params.order_id, customer_id: auth.actor_id }, { take: 1 })
  const order = orders[0]
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const cancellable = (process.env.MAXX_CANCELLABLE_ORDER_STATUSES ?? "pending,awaiting_customer_confirmation").split(",").map((status) => status.trim())
  if (!cancellable.includes(order.order_status) || order.payment_status !== "unpaid") {
    return res.status(409).json({ code: "ORDER_CANNOT_BE_CANCELLED" })
  }
  const changes = { order_status: "cancelled", cancelled_reason: "customer_requested" }
  await runMaxxOrderMutation(req.scope, {
    order_id: order.id,
    staff_id: auth.actor_id,
    action: "order.customer_cancelled",
    changes,
  })
  res.json({ order: { ...order, ...changes } })
}
