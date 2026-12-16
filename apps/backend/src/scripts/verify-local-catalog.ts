import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

type Product = { id: string; min_price_mmk: number | null; variants?: Array<{ calculated_price?: { calculated_amount?: number | null } | null }> }

export default async function verifyLocalCatalog({ container }: ExecArgs) {
  const keys = await container.resolve(Modules.API_KEY).listApiKeys({ type: "publishable" }, { take: 100 })
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: regions } = await query.graph({ entity: "region", fields: ["id", "currency_code"], filters: { currency_code: "mmk" } })
  const region = regions[0]
  if (!region) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No MMK region")
  const base = "http://localhost:9000"
  for (const key of keys.filter((entry) => entry.token && !entry.revoked_at)) {
    const headers = { "x-publishable-api-key": key.token }
    const get = async (path: string) => {
      const response = await fetch(`${base}${path}`, { headers })
      return { status: response.status, body: await response.json() as any }
    }
    const catalog = await get(`/store/maxx/catalog?region_id=${region.id}&limit=100&sort=price_asc`)
    if (catalog.status !== 200) continue
    const products = catalog.body.products as Product[]
    const mismatches: string[] = []
    const available: Array<{ id: string; price: number }> = []
    for (const product of products) {
      const detail = await get(`/store/products/${product.id}?region_id=${region.id}`)
      if (detail.status !== 200) {
        mismatches.push(`${product.id}: detail HTTP ${detail.status}`)
        continue
      }
      const amounts = (detail.body.product?.variants ?? [])
        .map((variant: { calculated_price?: { calculated_amount?: number | null } }) => variant.calculated_price?.calculated_amount)
        .filter((amount: unknown): amount is number => typeof amount === "number")
      const detailMin = amounts.length ? Math.min(...amounts) : null
      if (detailMin !== product.min_price_mmk) mismatches.push(`${product.id}: catalog=${product.min_price_mmk}, detail=${detailMin}`)
      if (detailMin !== null) available.push({ id: product.id, price: detailMin })
    }
    const sorted = products.map((product) => product.min_price_mmk).filter((price): price is number => price !== null)
    const sortOk = sorted.every((price, index) => index === 0 || sorted[index - 1] <= price)
    let filterOk = true
    if (available.length) {
      const target = available[Math.floor(available.length / 2)].price
      const filtered = await get(`/store/maxx/catalog?region_id=${region.id}&limit=100&min_price=${target}&max_price=${target}`)
      filterOk = filtered.status === 200 && (filtered.body.products as Product[]).every((product) =>
        (product.variants ?? []).some((variant) => variant.calculated_price?.calculated_amount === target)
      )
    }
    console.log(JSON.stringify({ region_id: region.id, count: products.length, priced: available.length,
      unpriced: products.length - available.length, sort_asc_ok: sortOk, exact_price_filter_ok: filterOk,
      mismatches }, null, 2))
    if (mismatches.length || !sortOk || !filterOk) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Catalog price verification failed")
    return
  }
  throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "No publishable key could read the local catalog")
}
