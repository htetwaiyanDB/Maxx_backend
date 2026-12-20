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
  type StockItem = { id: string; sku: string | null; product_id: string | null; product_name: string | null; variant_name: string | null; image_url: string | null; available_quantity: number }
  const items: StockItem[] = []
  const locationItems: Array<StockItem & { location_id: string; location_name: string | null }> = []
  let count = 0
  let locationCount = 0
  const pageSize = 200
  for (let skip = 0; ; skip += pageSize) {
    const batch = await service.listInventoryItems({}, {
      take: pageSize, skip, select: ["id", "sku"], order: { id: "ASC" },
    })
    const availableById = new Map(batch.map((item) => [item.id, 0]))
    const itemById = new Map(batch.map((item) => [item.id, item]))
    if (batch.length) {
      const ids = batch.map((item) => item.id)
      for (let levelSkip = 0; ; levelSkip += pageSize) {
        const levels = await service.listInventoryLevels(
          { inventory_item_id: ids },
          { take: pageSize, skip: levelSkip, select: ["inventory_item_id", "location_id", "stocked_quantity", "reserved_quantity"] }
        )
        for (const level of levels) {
          const quantity = Number(level.stocked_quantity) - Number(level.reserved_quantity)
          availableById.set(level.inventory_item_id, (availableById.get(level.inventory_item_id) ?? 0) + quantity)
          if (Number.isFinite(quantity) && quantity <= threshold && level.location_id) {
            const inventoryItem = itemById.get(level.inventory_item_id)
            locationCount++
            locationItems.push({ id: level.inventory_item_id, sku: inventoryItem?.sku ?? null, product_id: null, product_name: null, variant_name: null, image_url: null, available_quantity: quantity, location_id: level.location_id, location_name: null })
            locationItems.sort((a, b) => a.available_quantity - b.available_quantity || a.id.localeCompare(b.id))
            if (locationItems.length > limit) locationItems.pop()
          }
        }
        if (levels.length < pageSize) break
      }
    }
    for (const item of batch) {
      const available = availableById.get(item.id) ?? 0
      if (!Number.isFinite(available) || available > threshold) continue
      if (count >= offset && items.length < limit) items.push({ id: item.id, sku: item.sku ?? null, product_id: null, product_name: null, variant_name: null, image_url: null, available_quantity: available })
      count++
    }
    if (batch.length < pageSize) break
  }
  if (items.length || locationItems.length) {
    const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "inventory_item",
      fields: ["id", "variants.title", "variants.product.id", "variants.product.title", "variants.product.thumbnail", "variants.product.images.url"],
      filters: { id: [...new Set([...items, ...locationItems].map((item) => item.id))] },
    })
    const names = new Map(data.map((item) => [item.id, item.variants?.[0]]))
    for (const item of [...items, ...locationItems]) {
      const variant = names.get(item.id)
      item.product_id = variant?.product?.id ?? null
      item.product_name = variant?.product?.title ?? null
      item.variant_name = variant?.title && variant.title !== "Default Variant" ? variant.title : null
      item.image_url = variant?.product?.thumbnail || variant?.product?.images?.[0]?.url || null
    }
  }
  if (locationItems.length) {
    const locations = await req.scope.resolve(Modules.STOCK_LOCATION).listStockLocations(
      { id: [...new Set(locationItems.map((item) => item.location_id))] },
      { take: locationItems.length, select: ["id", "name"] }
    )
    const locationNames = new Map(locations.map((location) => [location.id, location.name]))
    for (const item of locationItems) item.location_name = locationNames.get(item.location_id) ?? null
  }
  res.json({ items, count, location_items: locationItems, location_count: locationCount, limit, offset, threshold })
}
