import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { finderData } from "../../../product-finder/data"
import { productBrand, type CatalogProduct } from "../../../../../lib/maxx-catalog-filter"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const keyChannels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!keyChannels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })
  const channel = typeof req.query.sales_channel_id === "string" ? req.query.sales_channel_id.trim() : ""
  if (channel && !keyChannels.includes(channel)) return res.status(400).json({ code: "INVALID_SALES_CHANNEL" })
  if (!channel && keyChannels.length !== 1) {
    return res.status(400).json({ code: "SALES_CHANNEL_SELECTION_REQUIRED" })
  }
  const { brands, models, compatibilities, products } = await finderData(
    req.scope, [channel || keyChannels[0]], undefined, undefined, false
  )
  const publishedIds = new Set(products.map((product: CatalogProduct) => product.id))
  const fitments = compatibilities.filter((row: { product_id: string }) => publishedIds.has(row.product_id))
  const usedBrandIds = new Set(fitments.map((row: { brand_id: string }) => row.brand_id))
  const productBrands = new Set<string>()
  for (const product of products as CatalogProduct[]) {
    const brand = productBrand(product)
    if (brand) productBrands.add(brand)
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const categories: Array<{ id: string; name: string; parent_category_id?: string | null; is_active: boolean; is_internal: boolean; metadata?: Record<string, unknown> | null }> = []
  for (let skip = 0; ; skip += 100) {
    const { data } = await query.graph({
      entity: "product_category",
      fields: ["id", "name", "parent_category_id", "is_active", "is_internal", "metadata"],
      pagination: { skip, take: 100 },
    })
    categories.push(...data as typeof categories)
    if (data.length < 100) break
  }
  return res.json({
    product_brands: [...productBrands].sort((a, b) => a.localeCompare(b)),
    categories: categories.filter((category) => category.is_active && !category.is_internal)
      .map((category) => ({ id: category.id, name: category.name,
        name_my: typeof category.metadata?.name_my === "string" ? category.metadata.name_my : null,
        image_url: typeof category.metadata?.image_url === "string" ? category.metadata.image_url : null,
        parent_category_id: category.parent_category_id ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    motorcycle_brands: brands.filter((brand: { id: string }) => usedBrandIds.has(brand.id))
      .map((brand: { id: string; name: string; name_my?: string; name_en?: string }) => ({
        id: brand.id,
        name: brand.name,
        name_my: brand.name_my ?? null,
        name_en: brand.name_en ?? null,
        models: models.filter((model: { id: string; brand_id: string }) => model.brand_id === brand.id &&
          fitments.some((row: { brand_id: string; model_id?: string | null }) =>
            row.brand_id === brand.id && (!row.model_id || row.model_id === model.id)))
          .map((model: { id: string; name: string; name_my?: string; name_en?: string; model_year?: number; variant?: string }) => ({
            id: model.id,
            name: model.name,
            name_my: model.name_my ?? null,
            name_en: model.name_en ?? null,
            model_year: model.model_year ?? null,
            variant: model.variant ?? null,
          })),
      })),
  })
}
