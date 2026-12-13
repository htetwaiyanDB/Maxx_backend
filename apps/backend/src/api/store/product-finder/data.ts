import { ContainerRegistrationKeys, QueryContext } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../../modules/maxx"

export const normalize = (value: string) => value.trim().toLocaleLowerCase()

export async function finderData(scope: any, salesChannelIds: string[], regionId?: string) {
  const maxx = scope.resolve(MAXX_MODULE)
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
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
        "*images", "*variants", "variants.calculated_price", "*collection",
        "*categories", "sales_channels.id",
      ],
      filters: { status: "published" },
      pagination: { skip, take: 100, order: { id: "ASC" } },
      context: {
        variants: {
          calculated_price: QueryContext(regionId ? { region_id: regionId } : { currency_code: "mmk" }),
        },
      },
    })
    products.push(...result.data)
    if (result.data.length < 100) break
  }
  const visible = products.filter((product) =>
    product.sales_channels?.some((channel: { id: string }) => salesChannelIds.includes(channel.id))
  )
  return { brands, models, compatibilities, products: visible }
}
