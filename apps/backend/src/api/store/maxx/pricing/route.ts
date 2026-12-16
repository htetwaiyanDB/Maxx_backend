import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const variantId = typeof req.query.variant_id === "string" ? req.query.variant_id : undefined
  const quantity = Number(req.query.quantity)

  if (!variantId || !Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) {
    return res.status(400).json({
      code: "INVALID_PRICING_QUERY",
      message: "variant_id and an integer quantity between 1 and 100000 are required",
    })
  }

  const maxx = req.scope.resolve(MAXX_MODULE)
  const tierPricingEnabled = process.env.MAXX_APPLY_TIER_PRICING === "true"
  const tiers = tierPricingEnabled
    ? await maxx.listQuantityPriceTiers({ variant_id: variantId, is_active: true }, { take: 100 })
    : []
  const matchedTier = [...tiers]
    .filter((tier: { min_qty: number; max_qty?: number | null }) =>
      tier.min_qty <= quantity && (tier.max_qty == null || tier.max_qty >= quantity)
    )
    .sort((a: { min_qty: number }, b: { min_qty: number }) => b.min_qty - a.min_qty)[0]

  res.json({
    variant_id: variantId,
    quantity,
    currency_code: "mmk",
    tier_pricing_enabled: tierPricingEnabled,
    tier_applied: Boolean(matchedTier),
    unit_price_mmk: matchedTier ? Number(matchedTier.tier_price_mmk) : null,
    tier: matchedTier ?? null,
  })
}
