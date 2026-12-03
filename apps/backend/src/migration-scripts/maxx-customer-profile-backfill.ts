import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { syncCustomerProfile } from "../lib/customer-profile"
import { MAXX_MODULE } from "../modules/maxx"

export default async function backfillMaxxCustomerProfiles({ container }: { container: MedusaContainer }) {
  const service = container.resolve(MAXX_MODULE)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const seen = new Set<string>()
  let offset = 0
  let updated = 0

  while (true) {
    const [orders] = await service.listAndCountMaxxOrders({}, {
      take: 100,
      skip: offset,
      order: { created_at: "DESC" },
    })

    for (const order of orders) {
      if (!order.customer_id || seen.has(order.customer_id)) continue
      seen.add(order.customer_id)
      await syncCustomerProfile(container, order.customer_id, {
        name: order.customer_name,
        phone: order.phone_number,
      })
      updated++
    }

    offset += orders.length
    if (orders.length < 100) break
  }

  logger.info(`Checked ${updated} Maxx customer profiles against their latest order`)
}
