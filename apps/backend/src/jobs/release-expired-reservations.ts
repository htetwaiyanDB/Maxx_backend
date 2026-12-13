import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { releaseOrderStockReservations } from "../lib/inventory-reservations"
import { MAXX_MODULE } from "../modules/maxx"

export default async function releaseExpiredReservations(container: MedusaContainer) {
  if (process.env.STOCK_RESERVATION_ENABLED !== "true") return
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve(MAXX_MODULE)
  const now = Date.now()
  const pageSize = 500
  for (let skip = 0; ; skip += pageSize) {
    const orders = await service.listMaxxOrders({}, { take: pageSize, skip, order: { id: "ASC" } })
    for (const order of orders) {
      if (!order.reservation_expires_at || new Date(order.reservation_expires_at).getTime() > now) continue
      if (order.payment_status === "paid" || ["cancelled", "expired", "completed"].includes(order.order_status)) continue
      await service.updateMaxxOrders({ id: order.id, order_status: "expired", reservation_expires_at: null })
      // The rows are deleted through the same helper the cancel path uses, so a
      // reservation released here is never held twice.
      const released = await releaseOrderStockReservations(container, order.id)
      await service.createMaxxAuditEvents({
        entity_type: "maxx_order",
        entity_id: order.id,
        action: "inventory.reservation_released",
        actor_id: null,
        metadata: {
          reason: "reservation_ttl_expired",
          released_reservations: released.released,
          occurred_at: new Date().toISOString(),
        },
      })
      logger.info(`Expired MaxX reservation for ${order.display_id}`)
    }
    if (orders.length < pageSize) break
  }
}

export const config = { name: "release-expired-reservations", schedule: "*/10 * * * *" }
