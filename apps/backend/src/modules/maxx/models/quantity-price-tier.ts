import { model } from "@medusajs/framework/utils"

const QuantityPriceTier = model.define("quantity_price_tier", {
  id: model.id().primaryKey(),
  product_id: model.text().nullable(),
  variant_id: model.text().nullable(),
  min_qty: model.number(),
  max_qty: model.number().nullable(),
  tier_price_mmk: model.bigNumber(),
  currency_code: model.text().default("mmk"),
  calculation_scope: model.text().default("per_variant"),
  is_active: model.boolean().default(true),
})

export default QuantityPriceTier
