import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { requireStaff } from "../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const threshold = Number(req.query.threshold ?? 5)
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 10_000 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    return res.status(400).json({ code: "INVALID_LOW_STOCK_QUERY" })
  }
  const service = req.scope.resolve(Modules.INVENTORY)
  const items: Array<{ id: string; sku: string | null; product_name: string | null; variant_name: string | null; image_url: string | null; available_quantity: number }> = []
  let count = 0
  const pageSize = 200
  for (let skip = 0; ; skip += pageSize) {
    const batch = await service.listInventoryItems({}, {
      take: pageSize, skip, select: ["id", "sku"], order: { id: "ASC" },
    })
    const availableById = new Map(batch.map((item) => [item.id, 0]))
    if (batch.length) {
      const ids = batch.map((item) => item.id)
      for (let levelSkip = 0; ; levelSkip += pageSize) {
        const levels = await service.listInventoryLevels(
          { inventory_item_id: ids },
          { take: pageSize, skip: levelSkip, select: ["inventory_item_id", "stocked_quantity", "reserved_quantity"] }
        )
        for (const level of levels) {
          const quantity = Number(level.stocked_quantity) - Number(level.reserved_quantity)
          availableById.set(level.inventory_item_id, (availableById.get(level.inventory_item_id) ?? 0) + quantity)
        }
        if (levels.length < pageSize) break
      }
    }
    for (const item of batch) {
      const available = availableById.get(item.id) ?? 0
      if (!Number.isFinite(available) || available > threshold) continue
      if (count >= offset && items.length < limit) items.push({ id: item.id, sku: item.sku ?? null, product_name: null, variant_name: null, image_url: null, available_quantity: available })
      count++
    }
    if (batch.length < pageSize) break
  }
  if (items.length) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "inventory_item",
      fields: ["id", "variants.title", "variants.product.title", "variants.product.thumbnail", "variants.product.images.url"],
      filters: { id: items.map((item) => item.id) },
    })
    const names = new Map(data.map((item) => [item.id, item.variants?.[0]]))
    for (const item of items) {
      const variant = names.get(item.id)
      item.product_name = variant?.product?.title ?? null
      item.variant_name = variant?.title && variant.title !== "Default Variant" ? variant.title : null
      item.image_url = variant?.product?.thumbnail || variant?.product?.images?.[0]?.url || null
    }
  }
  res.json({ items, count, limit, offset, threshold })
}
