import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { getAuthContext } from "../../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { assertVoucherEligibility, buildCheckoutItems, selectQuantityTier } from "../../../../../modules/maxx/checkout"
import { assertVoucherUsageLimits } from "../../../../../workflows/maxx/create-order"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, unknown>
  const code = typeof body.code === "string" ? body.code.trim() : ""
  const cartId = typeof body.cart_id === "string" ? body.cart_id.trim() : ""
  if (!code || !cartId || code.length > 100) return res.status(400).json({ code: "INVALID_VOUCHER_QUOTE" })

  const keyChannels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!keyChannels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })

  const maxx = req.scope.resolve(MAXX_MODULE)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: ["id", "currency_code", "completed_at", "customer_id", "sales_channel_id",
      "items.id", "items.title", "items.quantity", "items.unit_price", "items.variant_id",
      "items.product_id", "items.product_title", "items.product_handle", "items.variant_title",
      "items.variant_sku", "items.thumbnail", "items.requires_shipping"],
    filters: { id: cartId },
  })
  const cart = data[0] as Record<string, any> | undefined
  if (!cart || cart.completed_at || !keyChannels.includes(cart.sales_channel_id)) {
    return res.status(404).json({ code: "CART_NOT_FOUND" })
  }
  if (String(cart.currency_code).toLowerCase() !== "mmk") {
    return res.status(400).json({ code: "MAXX_CART_CURRENCY_NOT_SUPPORTED" })
  }

  const auth = getAuthContext(req)
  const customerId = auth?.actor_type === "customer" ? auth.actor_id ?? null : null
  if (cart.customer_id && cart.customer_id !== customerId) return res.status(404).json({ code: "CART_NOT_FOUND" })

  try {
    const candidates = [...new Set([code, code.toUpperCase()])]
    const [voucher] = await maxx.listVouchers({ code: candidates, is_active: true }, { take: 1 })
    if (!voucher) return res.status(400).json({ code: "VOUCHER_NOT_FOUND" })

    const items = cart.items ?? []
    const variantIds = [...new Set(items.map((item: { variant_id?: string }) => item.variant_id).filter(Boolean))] as string[]
    const tiers = process.env.MAXX_APPLY_TIER_PRICING === "true" && variantIds.length
      ? await maxx.listQuantityPriceTiers({ variant_id: variantIds, is_active: true }) : []
    const snapshot = buildCheckoutItems({
      items,
      applyTierPricing: process.env.MAXX_APPLY_TIER_PRICING === "true",
      tierFor: (variantId, quantity) => {
        const tier = selectQuantityTier(tiers.filter((entry) => entry.variant_id === variantId), quantity)
        return tier ? { tier_price_mmk: Number(tier.tier_price_mmk), min_qty: tier.min_qty,
          max_qty: tier.max_qty } : null
      },
    })
    // Guests can see a price estimate, but their personal usage limit can only
    // be checked after phone verification. The checkout workflow checks it again.
    const requiresAuth = voucher.per_customer_usage_limit != null && !customerId
    const phone = typeof auth?.user_metadata?.phone_number === "string" ? auth.user_metadata.phone_number : ""
    await assertVoucherUsageLimits(maxx, requiresAuth
      ? { ...voucher, per_customer_usage_limit: null } : voucher, customerId, phone)

    const eligibleCategories = Array.isArray(voucher.eligible_category_ids) ? voucher.eligible_category_ids : []
    const categoryIdsByProduct = new Map<string, string[]>()
    if (eligibleCategories.length) {
      const productIds = [...new Set(snapshot.items.map((item) => item.product_id).filter(Boolean))] as string[]
      if (productIds.length) {
        const { data: products } = await query.graph({
          entity: "product", fields: ["id", "categories.id"], filters: { id: productIds },
        })
        for (const product of products as Array<{ id: string; categories?: Array<{ id: string }> }>) {
          categoryIdsByProduct.set(product.id, (product.categories ?? []).map((category) => category.id))
        }
      }
    }
    assertVoucherEligibility(voucher, snapshot.items.map((item) => ({
      product_id: item.product_id,
      category_ids: item.product_id ? categoryIdsByProduct.get(item.product_id) ?? [] : [],
    })))
    const discount = await maxx.voucherDiscount({ voucher, subtotalMmk: snapshot.subtotal_mmk })
    return res.json({ valid: true, requires_auth: requiresAuth, code: voucher.code, subtotal_mmk: snapshot.subtotal_mmk,
      discount_mmk: discount, total_mmk: snapshot.subtotal_mmk - discount,
      minimum_order_mmk: Number(voucher.minimum_order_mmk) })
  } catch (error) {
    if (error instanceof MedusaError) return res.status(400).json({ code: error.message })
    throw error
  }
}
