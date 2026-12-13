import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { releaseOrderStockReservations } from "../lib/inventory-reservations"
import { readMaxxRuntimeConfig } from "../lib/maxx-config"
import { MAXX_MODULE } from "../modules/maxx"

export default async function expireStaleOrders(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve(MAXX_MODULE)
  const now = Date.now()
  // Read through the config helper: a non-numeric env value used to produce NaN,
  // which compared false and expired every matching order on the first run.
  const { orderConfirmationExpiryHours: confirmationHours, orderPaymentExpiryHours: paymentHours } =
    readMaxxRuntimeConfig()
  const pageSize = 500
  for (let skip = 0; ; skip += pageSize) {
    const orders = await service.listMaxxOrders({}, { take: pageSize, skip, order: { id: "ASC" } })
    for (const order of orders) {
      const threshold = order.order_status === "awaiting_customer_confirmation"
        ? confirmationHours
        : order.order_status === "awaiting_payment" ? paymentHours : null
      if (threshold === null || order.payment_status === "paid") continue
      const created = new Date(order.created_at).getTime()
      if (!Number.isFinite(created) || now - created < threshold * 60 * 60 * 1000) continue
      await service.updateMaxxOrders({ id: order.id, order_status: "expired", reservation_expires_at: null })
      // An expired order no longer holds stock; the release job would otherwise
      // pick up the same rows ten minutes later.
      const released = await releaseOrderStockReservations(container, order.id)
      await service.createMaxxAuditEvents({
        entity_type: "maxx_order",
        entity_id: order.id,
        action: "order.expired",
        actor_id: null,
        metadata: {
          previous_status: order.order_status,
          reason: "expiry_threshold_exceeded",
          released_reservations: released.released,
          occurred_at: new Date().toISOString(),
        },
      })
      logger.info(`Expired stale MaxX order ${order.display_id}`)
    }
    if (orders.length < pageSize) break
  }
}

export const config = { name: "expire-stale-maxx-orders", schedule: "0 * * * *" }
