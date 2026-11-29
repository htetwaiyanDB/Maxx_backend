import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateStoresWorkflow } from "@medusajs/medusa/core-flows"

/**
 * Store name shown in the admin sidebar and on the store settings page.
 *
 * Only stores that still carry the name written by the initial data seed are
 * renamed, so a name set from the dashboard is never overwritten.
 */
const STORE_NAME = "Maxx Moto"
const SEEDED_STORE_NAMES = ["Default Store", "Medusa Store"]

export default async function storeBranding({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: stores } = await query.graph({
    entity: "store",
    fields: ["id", "name"],
  })

  for (const store of stores) {
    if (!SEEDED_STORE_NAMES.includes(store.name)) {
      continue
    }

    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: { name: STORE_NAME },
      },
    })

    logger.info(`Renamed store "${store.name}" to "${STORE_NAME}".`)
  }
}
