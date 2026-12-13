import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils"
import { resolveMaxxCatalogPricingContext } from "../../../lib/maxx-catalog-pricing"
import { MAXX_MODULE } from "../../../modules/maxx"

export const normalize = (value: string) => value.trim().toLocaleLowerCase()

export async function finderData(
  scope: any,
  salesChannelIds: string[],
  regionId?: string,
  customerId?: string,
  includePricing = true
) {
  const maxx = scope.resolve(MAXX_MODULE)
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const pricingContext = includePricing
    ? await resolveMaxxCatalogPricingContext(query, regionId, customerId) : null
  const brands: any[] = []
  const models: any[] = []
  for (let skip = 0; ; skip += 200) {
    const page = await maxx.listMotorcycleBrands({ is_active: true }, { skip, take: 200, order: { id: "ASC" } })
    brands.push(...page)
    if (page.length < 200) break
  }
  for (let skip = 0; ; skip += 200) {
    const page = await maxx.listMotorcycleModels({ is_active: true }, { skip, take: 200, order: { id: "ASC" } })
    models.push(...page)
    if (page.length < 200) break
  }
  const compatibilities = []
  for (let skip = 0; ; skip += 200) {
    const page = await maxx.listProductCompatibilities({}, { skip, take: 200, order: { id: "ASC" } })
    compatibilities.push(...page)
    if (page.length < 200) break
  }

  // Query only published products in batches, including those with universal metadata.
  const products: any[] = []
  for (let skip = 0; ; skip += 100) {
    const result = await query.graph({
      entity: "product",
      fields: [
        "id", "title", "subtitle", "handle", "thumbnail", "description", "metadata", "created_at",
        "*images", "*variants", "*collection",
        ...(includePricing
          ? ["variants.calculated_price.calculated_amount", "variants.calculated_price.original_amount"]
          : []),
        "*categories", "sales_channels.id",
      ],
      filters: { status: "published" },
      pagination: { skip, take: 100, order: { id: "ASC" } },
      ...(pricingContext ? { context: { variants: {
        calculated_price: QueryContext(pricingContext),
      } } } : {}),
    })
    products.push(...result.data)
    if (result.data.length < 100) break
  }
  const visible = products.filter((product) =>
    product.sales_channels?.some((channel: { id: string }) => salesChannelIds.includes(channel.id))
  )
  return { brands, models, compatibilities, products: visible }
}
