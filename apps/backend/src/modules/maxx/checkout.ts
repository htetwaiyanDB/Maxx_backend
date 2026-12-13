import { MedusaError } from "@medusajs/framework/utils"

/**
 * MaxX prices, vouchers and payment instructions are all denominated in MMK, so
 * a cart in another currency has no meaning for this store and is refused
 * instead of being converted at an unknown rate.
 */
export const MAXX_CURRENCY_CODE = "mmk"

/** Delivery preferences retained until staff confirms the final method. */
export const MAXX_DELIVERY_PREFERENCES = ["direct_delivery", "bus_gate", "consult"] as const
export type MaxxDeliveryPreference = (typeof MAXX_DELIVERY_PREFERENCES)[number]

export const MAXX_NOTE_MAX_LENGTH = 1000
export const MAXX_IDEMPOTENCY_KEY_MIN_LENGTH = 8
export const MAXX_IDEMPOTENCY_KEY_MAX_LENGTH = 128

export type MaxxCheckoutProfile = {
  customer_name: string
  phone_number: string
  region: string
  township: string
  delivery_preference: MaxxDeliveryPreference
}

function requiredText(value: unknown, code: string, maxLength = 200): string {
  if (typeof value !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, code)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) throw new MedusaError(MedusaError.Types.INVALID_DATA, code)
  return trimmed
}

/**
 * Validates the customer-supplied half of a checkout. The phone number is
 * validated separately (`requirePhoneInput` + the module's own normaliser) so
 * the number stored on the order is the E.164 form used by the OTP flow.
 */
export function normalizeCheckoutProfile(
  input: Record<string, unknown>
): Omit<MaxxCheckoutProfile, "phone_number"> {
  const customerName = requiredText(input.customer_name, "MAXX_CUSTOMER_NAME_REQUIRED")
  const region = requiredText(input.region, "MAXX_REGION_REQUIRED", 120)
  const township = requiredText(input.township, "MAXX_TOWNSHIP_REQUIRED", 120)
  const preference = requiredText(input.delivery_preference, "MAXX_DELIVERY_PREFERENCE_REQUIRED", 40)
  if (!MAXX_DELIVERY_PREFERENCES.includes(preference as MaxxDeliveryPreference)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_DELIVERY_PREFERENCE")
  }

  return {
    customer_name: customerName,
    region,
    township,
    delivery_preference: preference as MaxxDeliveryPreference,
  }
}

export function requirePhoneInput(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_PHONE_NUMBER_REQUIRED")
  }
  return value.trim()
}


/**
 * The client sends one key per checkout attempt and repeats it when the request
 * is retried, which is what makes order creation safe to call twice. Keys that
 * are too short are rejected because they are trivially guessable.
 */
export function assertIdempotencyKey(value: unknown): string {
  if (typeof value !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_IDEMPOTENCY_KEY_REQUIRED")
  const key = value.trim()
  if (
    key.length < MAXX_IDEMPOTENCY_KEY_MIN_LENGTH ||
    key.length > MAXX_IDEMPOTENCY_KEY_MAX_LENGTH ||
    !/^[A-Za-z0-9:_-]+$/.test(key)
  ) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_IDEMPOTENCY_KEY")
  }
  return key
}

export function normalizeCheckoutNote(value: unknown): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_NOTE")
  const note = value.trim()
  if (!note) return null
  if (note.length > MAXX_NOTE_MAX_LENGTH) throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_NOTE")
  return note
}

/** No 0/O/1/I: staff read these identifiers back over the phone and on Viber. */
const DISPLAY_ID_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"

/**
 * Human-readable order number (`MAXX-261129-7KQ4M2`). The random suffix plus the
 * unique index on `display_id` keeps it collision free without a counter table.
 */
export function generateMaxxDisplayId(now: Date = new Date(), random: () => number = Math.random): string {
  const stamp = [
    String(now.getUTCFullYear()).slice(-2),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
  ].join("")
  let suffix = ""
  for (let index = 0; index < 6; index++) {
    suffix += DISPLAY_ID_ALPHABET[Math.floor(random() * DISPLAY_ID_ALPHABET.length)]
  }
  return `MAXX-${stamp}-${suffix}`
}

export type MaxxCartItemForSnapshot = {
  id: string
  variant_id?: string | null
  product_id?: string | null
  product_title?: string | null
  product_handle?: string | null
  variant_title?: string | null
  variant_sku?: string | null
  title: string
  thumbnail?: string | null
  quantity: number | string
  unit_price: number | string
  requires_shipping?: boolean | null
}

export type MaxxTierMatch = { tier_price_mmk: number; min_qty: number; max_qty?: number | null }

export type MaxxCheckoutItemSnapshot = {
  cart_item_id: string
  variant_id: string | null
  product_id: string | null
  product_title: string
  product_handle: string | null
  variant_title: string | null
  sku: string | null
  title: string
  thumbnail: string | null
  quantity: number
  cart_unit_price_mmk: number
  unit_price_mmk: number
  line_total_mmk: number
  tier_applied: boolean
  tier_min_qty: number | null
  requires_shipping: boolean
}

/**
 * Builds the immutable line snapshot stored on the order. The cart price is
 * always recorded next to the charged price so staff can see when a quantity
 * tier changed it. Tier pricing only applies when the store opts in
 * (`MAXX_APPLY_TIER_PRICING`), because the tier table is not yet part of the
 * Medusa price lists the cart is calculated from.
 */
export function buildCheckoutItems(input: {
  items: MaxxCartItemForSnapshot[]
  applyTierPricing: boolean
  tierFor?: (variantId: string, quantity: number) => MaxxTierMatch | null
}): { items: MaxxCheckoutItemSnapshot[]; subtotal_mmk: number } {
  const items = input.items.map((item) => {
    const quantity = Number(item.quantity)
    const cartUnitPrice = Number(item.unit_price)
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_CART_ITEM_QUANTITY")
    }
    if (!Number.isFinite(cartUnitPrice) || cartUnitPrice < 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_CART_ITEM_PRICE")
    }

    const variantId = item.variant_id ?? null
    const tier = input.applyTierPricing && variantId && input.tierFor ? input.tierFor(variantId, quantity) : null
    const unitPrice = tier ? Number(tier.tier_price_mmk) : cartUnitPrice
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_CART_ITEM_PRICE")
    }

    return {
      cart_item_id: item.id,
      variant_id: variantId,
      product_id: item.product_id ?? null,
      product_title: item.product_title ?? item.title,
      product_handle: item.product_handle ?? null,
      variant_title: item.variant_title ?? null,
      sku: item.variant_sku ?? null,
      title: item.title,
      thumbnail: item.thumbnail ?? null,
      quantity,
      cart_unit_price_mmk: cartUnitPrice,
      unit_price_mmk: unitPrice,
      line_total_mmk: unitPrice * quantity,
      tier_applied: Boolean(tier),
      tier_min_qty: tier ? Number(tier.min_qty) : null,
      requires_shipping: item.requires_shipping !== false,
    }
  })

  if (!items.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_CART_EMPTY")

  return {
    items,
    subtotal_mmk: items.reduce((sum, item) => sum + item.line_total_mmk, 0),
  }
}

/**
 * The matching tier is the one with the greatest `min_qty` that still covers the
 * quantity. Shared with `MaxxModuleService.tierPrice` so the pricing endpoint and
 * the checkout cannot disagree.
 */
export function selectQuantityTier<
  T extends { min_qty: number | string; max_qty?: number | string | null; tier_price_mmk: number | string }
>(tiers: T[], quantity: number): T | null {
  const match = tiers
    .filter(
      (tier) => Number(tier.min_qty) <= quantity && (tier.max_qty == null || Number(tier.max_qty) >= quantity)
    )
    .sort((left, right) => Number(right.min_qty) - Number(left.min_qty))[0]
  return match ?? null
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
    : []
}

/**
 * Vouchers may be limited to specific products or categories. A cart with an
 * ineligible line is refused rather than silently discounted, because partial
 * eligibility rules have not been agreed with the client yet (see
 * CLIENT_DECISIONS_REQUIRED.md).
 */
export function assertVoucherEligibility(
  voucher: { eligible_product_ids?: unknown; eligible_category_ids?: unknown },
  items: Array<{ product_id: string | null; category_ids?: string[] | null }>
): void {
  const productIds = stringArray(voucher.eligible_product_ids)
  const categoryIds = stringArray(voucher.eligible_category_ids)
  if (!productIds.length && !categoryIds.length) return

  const eligible = items.every((item) => {
    if (!item.product_id) return false
    if (productIds.length && productIds.includes(item.product_id)) return true
    if (categoryIds.length) {
      return (item.category_ids ?? []).some((categoryId) => categoryIds.includes(categoryId))
    }
    return false
  })
  if (!eligible) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_VOUCHER_NOT_ELIGIBLE")
}

/** Statuses after which an order no longer holds stock or blocks a new order. */
export const MAXX_CLOSED_ORDER_STATUSES: readonly string[] = ["cancelled", "expired"]

export function isActiveMaxxOrderStatus(status: unknown): boolean {
  return !MAXX_CLOSED_ORDER_STATUSES.includes(String(status ?? ""))
}

export function computeOrderTotals(input: { subtotal_mmk: number; discount_mmk: number }): { total_mmk: number } {
  const subtotal = Number(input.subtotal_mmk)
  const discount = Number(input.discount_mmk)
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_ORDER_SUBTOTAL")
  }
  if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_ORDER_DISCOUNT")
  }
  return { total_mmk: subtotal - discount }
}

type MaxxOrderLike = Record<string, any>

/**
 * Customer-facing view of a MaxX order. Internal provenance (metadata, the staff
 * member who verified a payment) is dropped so the storefront can render the
 * confirmation and tracking pages straight from this payload.
 */
export function toPublicOrder(order: MaxxOrderLike) {
  return {
    id: order.id,
    display_id: order.display_id,
    customer_name: order.customer_name,
    phone_number: order.phone_number,
    region: order.region,
    township: order.township,
    delivery_preference: order.delivery_preference,
    order_status: order.order_status,
    payment_status: order.payment_status,
    delivery_status: order.delivery_status,
    items: order.items_snapshot ?? [],
    subtotal_mmk: Number(order.subtotal_mmk),
    discount_mmk: Number(order.discount_mmk),
    delivery_fee_mmk: Number(order.delivery_fee_mmk ?? 0),
    total_mmk: Number(order.total_mmk),
    voucher_code: order.voucher_code ?? null,
    delivery_details: order.delivery_details ?? null,
    payment_instructions: order.payment_instructions ?? null,
    payment_evidence: order.payment_evidence ?? null,
    payment_verification: order.payment_verification
      ? {
          decision: order.payment_verification.decision ?? null,
          received_amount_mmk: order.payment_verification.received_amount_mmk ?? null,
          verified_at: order.payment_verification.verified_at ?? null,
          verification_note: order.payment_verification.verification_note ?? null,
        }
      : null,
    dispatch_details: order.dispatch_details ?? null,
    delivery_tracking: order.delivery_tracking ?? null,
    viber_handoff_url: order.viber_handoff_url ?? null,
    reservation_expires_at: order.reservation_expires_at ?? null,
    confirmed_at: order.confirmed_at ?? null,
    cancelled_reason: order.cancelled_reason ?? null,
    created_at: order.created_at ?? null,
    updated_at: order.updated_at ?? null,
  }
}
