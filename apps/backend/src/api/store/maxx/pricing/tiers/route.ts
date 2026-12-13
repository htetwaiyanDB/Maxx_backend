import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const variantId = typeof req.query.variant_id === "string" ? req.query.variant_id.trim() : ""
  if (!variantId) return res.status(400).json({ code: "VARIANT_ID_REQUIRED" })

  const maxx = req.scope.resolve(MAXX_MODULE)
  const tiers = await maxx.listQuantityPriceTiers({ variant_id: variantId, is_active: true })
  res.json({
    variant_id: variantId,
    currency_code: "mmk",
    tiers: tiers.map((tier) => ({
      min_qty: Number(tier.min_qty),
      max_qty: tier.max_qty == null ? null : Number(tier.max_qty),
      tier_price_mmk: Number(tier.tier_price_mmk),
    })).sort((a, b) => a.min_qty - b.min_qty),
  })
}
