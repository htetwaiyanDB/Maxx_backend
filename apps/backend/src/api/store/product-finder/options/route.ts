import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { finderData } from "../data"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const channels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!channels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })
  const { brands, models, compatibilities, products } = await finderData(req.scope, channels)
  const publishedIds = new Set(products.map((product) => product.id))
  const hasUniversal = products.some((product) => product.metadata?.is_universal === true)
  const fitments = compatibilities.filter((row: any) => publishedIds.has(row.product_id))
  const brandIds = new Set(fitments.map((row: any) => row.brand_id))
  const modelIds = new Set(fitments.map((row: any) => row.model_id).filter(Boolean))
  res.json({ brands: brands.filter((brand: any) => hasUniversal || brandIds.has(brand.id)).map((brand: any) => ({
    id: brand.id,
    name: brand.name,
    models: models.filter((model: any) => model.brand_id === brand.id && (hasUniversal || modelIds.has(model.id)))
      .map((model: any) => ({ id: model.id, name: model.name, model_year: model.model_year })),
  })) })
}
