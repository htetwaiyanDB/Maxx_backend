import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../../../modules/maxx"

function stringParam(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const brandId = stringParam(req.query.brand_id)
  const modelId = stringParam(req.query.model_id)
  if (!brandId) return res.status(400).json({ code: "BRAND_REQUIRED" })
  const channels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!channels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })

  const maxx = req.scope.resolve(MAXX_MODULE)
  const [brand] = await maxx.listMotorcycleBrands({ id: brandId, is_active: true }, { take: 1 })
  if (!brand) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  if (modelId) {
    const [model] = await maxx.listMotorcycleModels(
      { id: modelId, brand_id: brandId, is_active: true },
      { take: 1 }
    )
    if (!model) return res.status(400).json({ code: "MODEL_DOES_NOT_BELONG_TO_BRAND" })
  }

  // A brand-wide fitment applies to every model of that brand. A model-specific
  // fitment applies only to that model. Unmapped products are never inferred.
  const matched = new Map<string, { is_guaranteed: boolean }>()
  const take = 100
  for (let skip = 0; ; skip += take) {
    const page = await maxx.listProductCompatibilities(
      { brand_id: brandId },
      { take, skip, order: { id: "ASC" } }
    )
    for (const row of page) {
      if (row.model_id && row.model_id !== modelId) continue
      const current = matched.get(row.product_id)
      matched.set(row.product_id, {
        is_guaranteed: Boolean(current?.is_guaranteed || row.is_guaranteed),
      })
    }
    if (page.length < take) break
  }

  const ids = [...matched.keys()]
  if (!ids.length) return res.json({ products: [], count: 0 })

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const products: Array<Record<string, unknown> & { id: string }> = []
  for (let offset = 0; offset < ids.length; offset += take) {
    const result = await query.graph({
      entity: "product",
      fields: ["id", "title", "handle", "thumbnail", "description", "status", "sales_channels.id"],
      filters: { id: ids.slice(offset, offset + take), status: "published" },
    })
    products.push(...(result.data as typeof products).filter((product) =>
      (product.sales_channels as Array<{ id: string }> | undefined)?.some((channel) => channels.includes(channel.id))
    ))
  }

  const visible = products.map(({ status, sales_channels, ...product }) => ({
    ...product,
    is_guaranteed: matched.get(product.id)?.is_guaranteed ?? false,
  }))
  res.json({ products: visible, count: visible.length })
}
