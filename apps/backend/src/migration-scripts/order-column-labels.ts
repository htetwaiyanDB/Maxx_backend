import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { batchPropertyLabelsWorkflow } from "@medusajs/medusa/core-flows"

/**
 * Column headers for the configurable admin Order list.
 *
 * The dashboard takes column names from the Settings module's property labels,
 * which is why they are defined here instead of in a dashboard customization.
 * Labels that already exist are left untouched, so a rename done from the
 * dashboard survives later migrations.
 */
const ORDER_COLUMN_LABELS = [
  { property: "display_id", label: "Order" },
  { property: "created_at", label: "Date" },
  { property: "customer.phone", label: "Contact" },
]

export default async function orderColumnLabels({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const settings = container.resolve(Modules.SETTINGS)

  const existing = await settings.listPropertyLabels({ entity: "Order" })
  const labeledProperties = new Set<string>(
    existing.map((label: { property: string }) => label.property)
  )

  const create = ORDER_COLUMN_LABELS.filter(
    (entry) => !labeledProperties.has(entry.property)
  ).map((entry) => ({ entity: "Order", ...entry }))

  if (!create.length) {
    return
  }

  await batchPropertyLabelsWorkflow(container).run({ input: { create } })

  logger.info(
    `Added Order column labels: ${create
      .map((entry) => `${entry.property} -> "${entry.label}"`)
      .join(", ")}`
  )
}
