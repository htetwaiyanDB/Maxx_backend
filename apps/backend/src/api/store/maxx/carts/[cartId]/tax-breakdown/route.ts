import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getAuthContext } from "../../../../../../lib/request-auth"

type TaxLine = { rate?: number | string | null }
type TaxableLine = { tax_lines?: TaxLine[] | null }
type CalculatedCart = {
  id: string
  customer_id?: string | null
  sales_channel_id?: string | null
  completed_at?: string | null
  subtotal: number | string
  tax_total: number | string
  total: number | string
  items?: TaxableLine[] | null
  shipping_methods?: TaxableLine[] | null
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const keyChannels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!keyChannels.length) return res.status(404).json({ code: "CART_NOT_FOUND" })

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: ["id", "customer_id", "sales_channel_id", "completed_at", "subtotal", "tax_total", "total",
      "items.id", "items.tax_lines.rate", "shipping_methods.id", "shipping_methods.tax_lines.rate"],
    filters: { id: req.params.cartId },
  })
  const cart = data[0] as CalculatedCart | undefined
  const auth = getAuthContext(req)
  const customerId = auth?.actor_type === "customer" ? auth.actor_id ?? null : null
  if (!cart || cart.completed_at || !cart.sales_channel_id || !keyChannels.includes(cart.sales_channel_id) ||
    (cart.customer_id && cart.customer_id !== customerId)) {
    return res.status(404).json({ code: "CART_NOT_FOUND" })
  }

  const taxTotal = Number(cart.tax_total)
  const taxLines = [...(cart.items ?? []), ...(cart.shipping_methods ?? [])]
    .flatMap((line) => line.tax_lines ?? [])
  const rates = taxLines.map((line) => line.rate == null ? NaN : Number(line.rate))
  const ratePercent = taxTotal !== 0 && rates.length > 0 &&
    rates.every((rate) => Number.isFinite(rate) && rate === rates[0]) ? rates[0] : null

  return res.json({
    cart_id: cart.id,
    subtotal_mmk: Number(cart.subtotal),
    tax_total_mmk: taxTotal,
    total_mmk: Number(cart.total),
    rate_percent: ratePercent,
  })
}
