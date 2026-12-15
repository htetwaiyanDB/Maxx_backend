import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { releaseOrderStockReservations } from "../lib/inventory-reservations"
import { MAXX_MODULE } from "../modules/maxx"

export default async function releaseExpiredReservations(container: MedusaContainer) {
  if (process.env.STOCK_RESERVATION_ENABLED !== "true") return
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve(MAXX_MODULE)
  const now = Date.now()
  const pageSize = 200
  let lastId: string | undefined
  for (;;) {
    const orders = await service.listMaxxOrders(
      { reservation_expires_at: { $lte: new Date(now) }, payment_status: { $ne: "paid" }, order_status: { $nin: ["cancelled", "expired", "completed"] }, ...(lastId ? { id: { $gt: lastId } } : {}) },
      { take: pageSize, select: ["id", "display_id"], order: { id: "ASC" } }
    )
    for (const order of orders) {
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
    lastId = orders[orders.length - 1].id
  }
}

export const config = { name: "release-expired-reservations", schedule: "*/10 * * * *" }
