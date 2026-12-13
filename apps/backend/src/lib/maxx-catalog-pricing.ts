import { MedusaError } from "@medusajs/framework/utils"

type PricingQuery = {
  graph: (input: any) => Promise<{ data: any[] }>
}

/** Match the region and customer-group context used by Medusa's product routes. */
export async function resolveMaxxCatalogPricingContext(
  query: PricingQuery,
  regionId?: string,
  customerId?: string
) {
  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "currency_code"],
    ...(regionId
      ? { filters: { id: regionId } }
      : { filters: { currency_code: "mmk" }, pagination: { take: 2, order: { id: "ASC" } } }),
  })
  if (!regionId && regions.length > 1) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MMK_REGION_REQUIRED")
  }
  const region = regions[0] as { id: string; currency_code: string } | undefined
  if (regionId && (!region || region.currency_code?.toLowerCase() !== "mmk")) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "INVALID_MMK_REGION")
  }

  const context: {
    currency_code: "mmk"
    region_id?: string
    customer?: { groups: Array<{ id: string }> }
  } = { currency_code: "mmk" }
  if (region) context.region_id = region.id

  if (customerId) {
    const { data: groups } = await query.graph({
      entity: "customer_group",
      fields: ["id"],
      filters: { customers: { id: customerId } },
    })
    context.customer = { groups: groups.map((group) => ({ id: group.id })) }
  }

  return context
}
