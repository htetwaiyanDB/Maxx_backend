import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, getVariantAvailability } from "@medusajs/framework/utils"
import { finderData } from "../../product-finder/data"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { getAuthContext } from "../../../../lib/request-auth"
import { filterCatalog, type CatalogProduct, type CatalogQuery } from "../../../../lib/maxx-catalog-filter"

const SORTS = ["recommended", "newest", "popular", "price_asc", "price_desc"] as const

function textParam(value: unknown): string | null {
  return value === undefined ? "" : typeof value === "string" ? value.trim() : null
}

function numericParam(value: string, minimum: number, maximum: number, integer = false): number | null {
  if (!value) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= minimum && number <= maximum && (!integer || Number.isInteger(number))
    ? number : NaN
}

function readQuery(raw: Record<string, unknown>): CatalogQuery | null {
  const keys = ["q", "category_id", "product_brand", "motorcycle_brand", "motorcycle_model", "model_year",
    "variant", "min_price", "max_price", "in_stock", "discounted", "sort", "limit", "offset",
    "region_id", "sales_channel_id"] as const
  const values: Record<string, string> = {}
  for (const key of keys) {
    const value = textParam(raw[key])
    if (value === null || value.length > 150) return null
    values[key] = value
  }
  const number = (key: string, min: number, max: number, integer = false) =>
    numericParam(values[key], min, max, integer)
  const limit = values.limit ? number("limit", 1, 100, true) : 20
  const offset = values.offset ? number("offset", 0, 1000000, true) : 0
  const minPrice = number("min_price", 0, 1000000000)
  const maxPrice = number("max_price", 0, 1000000000)
  const modelYear = number("model_year", 1, 9999, true)
  const sort = values.sort || "recommended"
  if (limit === null || offset === null || Number.isNaN(limit) || Number.isNaN(offset) ||
    Number.isNaN(minPrice) || Number.isNaN(maxPrice) || Number.isNaN(modelYear) ||
    (minPrice !== null && maxPrice !== null && minPrice > maxPrice) ||
    !SORTS.includes(sort as CatalogQuery["sort"]) ||
    !["", "true", "false"].includes(values.in_stock) ||
    !["", "true", "false"].includes(values.discounted)) return null
  return {
    q: values.q,
    category_id: values.category_id,
    product_brand: values.product_brand,
    motorcycle_brand: values.motorcycle_brand,
    motorcycle_model: values.motorcycle_model,
    model_year: modelYear,
    variant: values.variant,
    min_price: minPrice,
    max_price: maxPrice,
    in_stock: values.in_stock === "true",
    discounted: values.discounted === "true",
    sort: sort as CatalogQuery["sort"],
    limit: limit as number,
    offset: offset as number,
    region_id: values.region_id,
    sales_channel_id: values.sales_channel_id,
  }
}

async function popularityByProduct(maxx: any): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (let skip = 0; ; skip += 200) {
    const orders = await maxx.listMaxxOrders(
      { payment_status: "paid" },
      { skip, take: 200, select: ["id", "items_snapshot", "order_status"] }
    )
    for (const order of orders) {
      if (["cancelled", "expired", "returned"].includes(order.order_status)) continue
      const items = Array.isArray(order.items_snapshot) ? order.items_snapshot : []
      for (const item of items) {
        if (!item || typeof item.product_id !== "string") continue
        counts[item.product_id] = (counts[item.product_id] ?? 0) + Number(item.quantity || 0)
      }
    }
    if (orders.length < 200) break
  }
  return counts
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const params = readQuery(req.query as Record<string, unknown>)
  if (!params) return res.status(400).json({ code: "INVALID_CATALOG_QUERY" })

  const keyChannels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!keyChannels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })
  if (params.sales_channel_id && !keyChannels.includes(params.sales_channel_id)) {
    return res.status(400).json({ code: "INVALID_SALES_CHANNEL" })
  }
  if (!params.sales_channel_id && keyChannels.length !== 1) {
    return res.status(400).json({ code: "SALES_CHANNEL_SELECTION_REQUIRED" })
  }
  const channel = params.sales_channel_id || keyChannels[0]
  const auth = getAuthContext(req)
  const customerId = auth?.actor_type === "customer" ? auth.actor_id : undefined
  const { brands, models, compatibilities, products } = await finderData(
    req.scope, [channel], params.region_id || undefined, customerId
  )
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  let categoryPath: string | undefined
  if (params.category_id) {
    const { data } = await query.graph({
      entity: "product_category",
      fields: ["id", "mpath"],
      filters: { id: params.category_id },
    })
    if (!data.length) return res.status(400).json({ code: "CATEGORY_NOT_FOUND" })
    categoryPath = (data[0] as { mpath?: string }).mpath
  }

  const availability: Record<string, number | null> = {}
  const variantIds = [...new Set((products as CatalogProduct[])
    .flatMap((product) => product.variants ?? [])
    .filter((variant) => variant.manage_inventory !== false)
    .map((variant) => variant.id))]
  for (let start = 0; start < variantIds.length; start += 100) {
    const batch = await getVariantAvailability(query, {
      variant_ids: variantIds.slice(start, start + 100),
      sales_channel_id: channel,
    })
    for (const [id, value] of Object.entries(batch)) availability[id] = value.availability
  }

  const popularity = params.sort === "popular"
    ? await popularityByProduct(req.scope.resolve(MAXX_MODULE)) : undefined
  const result = filterCatalog({
    products: products as CatalogProduct[], brands, models, fitments: compatibilities,
    query: params, categoryPath, availability, popularity,
  })
  return res.json({ ...result, limit: params.limit, offset: params.offset })
}
