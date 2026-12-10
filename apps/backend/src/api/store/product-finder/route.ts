import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { finderData, normalize } from "./data"

function parameter(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function numberParameter(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined) return fallback
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 && number <= max ? number : null
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const brandName = normalize(parameter(req.query.brand))
  const modelName = normalize(parameter(req.query.model))
  const keyword = normalize(parameter(req.query.q))
  const limit = numberParameter(req.query.limit, 20, 100)
  const offset = numberParameter(req.query.offset, 0, 100000)
  if (!brandName || limit === null || offset === null) {
    return res.status(400).json({ code: "INVALID_FINDER_QUERY" })
  }
  const channels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!channels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })
  const { brands, models, compatibilities, products } = await finderData(
    req.scope, channels, parameter(req.query.region_id) || undefined
  )
  const brand = brands.find((item: any) =>
    [item.id, item.name, item.name_en, item.name_my, item.slug]
      .some((name) => typeof name === "string" && normalize(name) === brandName)
  )
  if (!brand) return res.json({ exactMatches: [], relatedProducts: [], count: 0, relatedCount: 0 })
  const model = modelName
    ? models.find((item: any) => item.brand_id === brand.id &&
      [item.id, item.name, item.name_en, item.name_my,
        item.model_year ? `${item.name} - ${item.model_year}` : undefined]
        .some((name) => typeof name === "string" && normalize(name) === modelName))
    : undefined
  if (modelName && !model) {
    return res.json({ exactMatches: [], relatedProducts: [], count: 0, relatedCount: 0 })
  }
  const matchingProducts = products.filter((product) => !keyword ||
    [product.title, product.handle, ...((product.variants ?? []).map((variant: any) => variant.sku))]
      .some((value) => typeof value === "string" && normalize(value).includes(keyword)))
  const exactIds = new Set(compatibilities
    .filter((row: any) => row.brand_id === brand.id && (!model || row.model_id === model.id))
    .map((row: any) => row.product_id))
  const relatedIds = new Set(compatibilities
    .filter((row: any) => row.brand_id === brand.id)
    .map((row: any) => row.product_id))
  const exact = matchingProducts.filter((product) => exactIds.has(product.id))
  const related = exact.length < 4
    ? matchingProducts.filter((product) => !exactIds.has(product.id) &&
      (relatedIds.has(product.id) || product.metadata?.is_universal === true))
    : []
  const clean = (product: any) => {
    const { metadata, sales_channels, ...storeProduct } = product
    return storeProduct
  }
  res.json({
    exactMatches: exact.slice(offset, offset + limit).map(clean),
    relatedProducts: related.slice(0, Math.max(0, 4 - exact.length)).map(clean),
    count: exact.length,
    relatedCount: related.length,
  })
}
