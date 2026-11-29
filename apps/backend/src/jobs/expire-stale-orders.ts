import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../modules/maxx"

export default async function expireStaleOrders({ container }: { container: any }) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({}, { take: 10000 })
  const now = Date.now()
  const confirmationHours = Math.max(1, Number(process.env.ORDER_CONFIRMATION_EXPIRY_HOURS ?? 24))
  const paymentHours = Math.max(1, Number(process.env.ORDER_PAYMENT_EXPIRY_HOURS ?? 48))
  for (const order of orders) {
    const threshold = order.order_status === "awaiting_customer_confirmation"
      ? confirmationHours
      : order.order_status === "awaiting_payment" ? paymentHours : null
    if (threshold === null || order.payment_status === "paid") continue
    const created = new Date(order.created_at).getTime()
    if (!Number.isFinite(created) || now - created < threshold * 60 * 60 * 1000) continue
    await service.updateMaxxOrders({ id: order.id, order_status: "expired" })
    await service.createMaxxAuditEvents({
      entity_type: "maxx_order",
      entity_id: order.id,
      action: "order.expired",
      actor_id: null,
      metadata: { previous_status: order.order_status, reason: "expiry_threshold_exceeded", occurred_at: new Date().toISOString() },
    })
    logger.info(`Expired stale MaxX order ${order.display_id}`)
  }
}

export const config = { name: "expire-stale-maxx-orders", schedule: "0 * * * *" }
