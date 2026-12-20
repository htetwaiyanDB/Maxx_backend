export type StockItem = {
  id: string
  sku: string | null
  product_id: string | null
  product_name: string | null
  variant_name: string | null
  image_url: string | null
  available_quantity: number
}

export type LocationStockItem = StockItem & {
  location_id: string
  location_name: string | null
}

export type LowStock = {
  items: StockItem[]
  count: number
  location_items: LocationStockItem[]
  location_count: number
}

export type StockVariantAlert = {
  item: StockItem
  total_quantity: number | null
  locations: Array<{ id: string; name: string; available_quantity: number }>
}

export type StockProductAlert = {
  key: string
  name: string
  image_url: string | null
  variants: StockVariantAlert[]
}

export function groupStockAlerts(stock: LowStock): StockProductAlert[] {
  const variants = new Map<string, StockVariantAlert>()
  for (const item of stock.location_items) {
    const alert = variants.get(item.id) ?? { item, total_quantity: null, locations: [] }
    alert.locations.push({ id: item.location_id, name: item.location_name || item.location_id, available_quantity: item.available_quantity })
    variants.set(item.id, alert)
  }
  for (const item of stock.items) {
    const alert = variants.get(item.id) ?? { item, total_quantity: null, locations: [] }
    alert.item = item
    alert.total_quantity = item.available_quantity
    variants.set(item.id, alert)
  }

  const products = new Map<string, StockProductAlert>()
  for (const alert of variants.values()) {
    const item = alert.item
    const key = item.product_id || item.id
    const product = products.get(key) ?? {
      key,
      name: item.product_name || item.sku || item.id,
      image_url: item.image_url,
      variants: [],
    }
    product.image_url ||= item.image_url
    product.variants.push(alert)
    products.set(key, product)
  }
  return [...products.values()]
}
