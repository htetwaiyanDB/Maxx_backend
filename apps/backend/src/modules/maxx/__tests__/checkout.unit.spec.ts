/// <reference types="jest" />

import {
  assertIdempotencyKey,
  assertVoucherEligibility,
  buildCheckoutItems,
  computeOrderTotals,
  generateMaxxDisplayId,
  isActiveMaxxOrderStatus,
  normalizeCheckoutNote,
  normalizeCheckoutProfile,
  selectQuantityTier,
  toPublicOrder,
} from "../checkout"
import { assertCheckoutReplayOwner } from "../../../workflows/maxx/create-order"

describe("checkout idempotency replay", () => {
  const order = { customer_id: "cus_owner", metadata: { cart_id: "cart_original" } }

  it("allows a retry for the same customer and cart", () => {
    expect(() => assertCheckoutReplayOwner(order, "cus_owner", "cart_original")).not.toThrow()
  })

  it("rejects reuse of the key by another customer or another cart", () => {
    expect(() => assertCheckoutReplayOwner(order, "cus_other", "cart_original"))
      .toThrow("MAXX_IDEMPOTENCY_KEY_CONFLICT")
    expect(() => assertCheckoutReplayOwner(order, "cus_owner", "cart_other"))
      .toThrow("MAXX_IDEMPOTENCY_KEY_CONFLICT")
  })
})

describe("assertIdempotencyKey", () => {
  it("accepts a key the client can repeat on retry", () => {
    expect(assertIdempotencyKey(" cart_123:attempt-1 ")).toBe("cart_123:attempt-1")
  })

  it("rejects missing, short and unreadable keys", () => {
    expect(() => assertIdempotencyKey(undefined)).toThrow("MAXX_IDEMPOTENCY_KEY_REQUIRED")
    expect(() => assertIdempotencyKey("short")).toThrow("MAXX_INVALID_IDEMPOTENCY_KEY")
    expect(() => assertIdempotencyKey("has space in it")).toThrow("MAXX_INVALID_IDEMPOTENCY_KEY")
    expect(() => assertIdempotencyKey("x".repeat(129))).toThrow("MAXX_INVALID_IDEMPOTENCY_KEY")
  })
})

describe("normalizeCheckoutProfile", () => {
  it("keeps help-me-choose distinct from direct delivery", () => {
    expect(normalizeCheckoutProfile({
      customer_name: "Aung Aung",
      region: "Yangon",
      township: "Hlaing",
      delivery_preference: "consult",
    }).delivery_preference).toBe("consult")
  })

  it("trims the delivery profile the staff confirmation reads", () => {
    expect(
      normalizeCheckoutProfile({
        customer_name: " Aung Aung ",
        region: " Yangon ",
        township: " Hlaing ",
        delivery_preference: "bus_gate",
      })
    ).toEqual({
      customer_name: "Aung Aung",
      region: "Yangon",
      township: "Hlaing",
      delivery_preference: "bus_gate",
    })
  })

  it("refuses an unknown delivery preference", () => {
    expect(() =>
      normalizeCheckoutProfile({
        customer_name: "Aung Aung",
        region: "Yangon",
        township: "Hlaing",
        delivery_preference: "drone",
      })
    ).toThrow("MAXX_INVALID_DELIVERY_PREFERENCE")
  })

  it("requires region and township because the courier needs both", () => {
    expect(() =>
      normalizeCheckoutProfile({
        customer_name: "Aung Aung",
        region: "  ",
        township: "Hlaing",
        delivery_preference: "direct_delivery",
      })
    ).toThrow("MAXX_REGION_REQUIRED")
    expect(() =>
      normalizeCheckoutProfile({
        customer_name: "Aung Aung",
        region: "Yangon",
        delivery_preference: "direct_delivery",
      })
    ).toThrow("MAXX_TOWNSHIP_REQUIRED")
  })
})

describe("normalizeCheckoutNote", () => {
  it("keeps an optional note and collapses empty input", () => {
    expect(normalizeCheckoutNote(" leave at gate ")).toBe("leave at gate")
    expect(normalizeCheckoutNote("   ")).toBeNull()
    expect(normalizeCheckoutNote(undefined)).toBeNull()
  })

  it("caps the note length", () => {
    expect(() => normalizeCheckoutNote("n".repeat(1001))).toThrow("MAXX_INVALID_NOTE")
  })
})

describe("computeOrderTotals", () => {
  it("subtracts the voucher discount from the subtotal", () => {
    expect(computeOrderTotals({ subtotal_mmk: 150_000, discount_mmk: 25_000 })).toEqual({ total_mmk: 125_000 })
  })

  it("refuses a discount larger than the order", () => {
    expect(() => computeOrderTotals({ subtotal_mmk: 10_000, discount_mmk: 10_001 })).toThrow(
      "MAXX_INVALID_ORDER_DISCOUNT"
    )
    expect(() => computeOrderTotals({ subtotal_mmk: -1, discount_mmk: 0 })).toThrow("MAXX_INVALID_ORDER_SUBTOTAL")
  })
})

describe("selectQuantityTier", () => {
  const tiers = [
    { min_qty: 1, max_qty: 9, tier_price_mmk: 10_000 },
    { min_qty: 10, max_qty: 49, tier_price_mmk: 9_000 },
    { min_qty: 50, max_qty: null, tier_price_mmk: 8_000 },
  ]

  it("picks the highest tier the quantity reaches", () => {
    expect(selectQuantityTier(tiers, 1)).toBe(tiers[0])
    expect(selectQuantityTier(tiers, 10)).toBe(tiers[1])
    expect(selectQuantityTier(tiers, 500)).toBe(tiers[2])
  })

  it("returns null below the first tier and outside a closed range", () => {
    expect(selectQuantityTier(tiers, 0)).toBeNull()
    expect(selectQuantityTier([{ min_qty: "5", max_qty: "9", tier_price_mmk: "9000" }], 10)).toBeNull()
  })

  it("reads numeric strings, because the table stores them as numeric", () => {
    expect(selectQuantityTier([{ min_qty: "5", max_qty: "9", tier_price_mmk: "9000" }], 7)).toMatchObject({
      tier_price_mmk: "9000",
    })
  })
})

describe("generateMaxxDisplayId", () => {
  it("formats a readable order number without ambiguous characters", () => {
    const id = generateMaxxDisplayId(new Date("2026-11-29T00:00:00.000Z"), () => 0)
    expect(id).toBe("MAXX-261129-222222")
    // Only the random suffix avoids 0/O/1/I; the date stamp is numeric.
    expect(id.slice(-6)).not.toMatch(/[01IO]/)
  })
})

describe("isActiveMaxxOrderStatus", () => {
  it("treats cancelled and expired orders as closed", () => {
    expect(isActiveMaxxOrderStatus("pending")).toBe(true)
    expect(isActiveMaxxOrderStatus("cancelled")).toBe(false)
    expect(isActiveMaxxOrderStatus("expired")).toBe(false)
  })
})
describe("buildCheckoutItems", () => {
  const cartItems = [
    {
      id: "item_1",
      variant_id: "variant_1",
      product_id: "prod_1",
      product_title: "Brake Pad",
      variant_title: "Front",
      variant_sku: "BP-F",
      title: "Brake Pad Front",
      quantity: "12",
      unit_price: 1_000,
    },
  ]

  it("keeps the cart price when tier pricing is off", () => {
    const { items, subtotal_mmk } = buildCheckoutItems({ items: cartItems, applyTierPricing: false })
    expect(items[0]).toMatchObject({
      cart_item_id: "item_1",
      sku: "BP-F",
      quantity: 12,
      cart_unit_price_mmk: 1_000,
      unit_price_mmk: 1_000,
      line_total_mmk: 12_000,
      tier_applied: false,
      tier_min_qty: null,
      requires_shipping: true,
    })
    expect(subtotal_mmk).toBe(12_000)
  })

  it("records both prices when a quantity tier changes the charge", () => {
    const { items, subtotal_mmk } = buildCheckoutItems({
      items: cartItems,
      applyTierPricing: true,
      tierFor: () => ({ tier_price_mmk: 900, min_qty: 10, max_qty: 49 }),
    })
    expect(items[0]).toMatchObject({
      cart_unit_price_mmk: 1_000,
      unit_price_mmk: 900,
      line_total_mmk: 10_800,
      tier_applied: true,
      tier_min_qty: 10,
    })
    expect(subtotal_mmk).toBe(10_800)
  })

  it("refuses an empty cart and an impossible quantity", () => {
    expect(() => buildCheckoutItems({ items: [], applyTierPricing: false })).toThrow("MAXX_CART_EMPTY")
    expect(() =>
      buildCheckoutItems({ items: [{ ...cartItems[0], quantity: 0 }], applyTierPricing: false })
    ).toThrow("MAXX_INVALID_CART_ITEM_QUANTITY")
  })
})

describe("assertVoucherEligibility", () => {
  const items = [
    { product_id: "prod_1", category_ids: ["pcat_oil"] },
    { product_id: "prod_2", category_ids: ["pcat_brake"] },
  ]

  it("allows an unrestricted voucher", () => {
    expect(() => assertVoucherEligibility({}, items)).not.toThrow()
  })

  it("requires every line to be eligible", () => {
    expect(() => assertVoucherEligibility({ eligible_product_ids: ["prod_1", "prod_2"] }, items)).not.toThrow()
    expect(() => assertVoucherEligibility({ eligible_product_ids: ["prod_1"] }, items)).toThrow(
      "MAXX_VOUCHER_NOT_ELIGIBLE"
    )
    expect(() =>
      assertVoucherEligibility({ eligible_category_ids: ["pcat_oil", "pcat_brake"] }, items)
    ).not.toThrow()
    expect(() => assertVoucherEligibility({ eligible_category_ids: ["pcat_oil"] }, items)).toThrow(
      "MAXX_VOUCHER_NOT_ELIGIBLE"
    )
  })
})

describe("toPublicOrder", () => {
  it("drops internal provenance and keeps what the storefront renders", () => {
    const publicOrder = toPublicOrder({
      id: "ord_1",
      display_id: "MAXX-261129-222222",
      customer_name: "Aung Aung",
      phone_number: "+959123456789",
      region: "Yangon",
      township: "Hlaing",
      delivery_preference: "bus_gate",
      order_status: "pending",
      payment_status: "unpaid",
      delivery_status: "unfulfilled",
      items_snapshot: [{ cart_item_id: "item_1" }],
      subtotal_mmk: "12000",
      discount_mmk: "2000",
      total_mmk: "10000",
      voucher_code: "MAXNEW",
      idempotency_key: "cart_123:attempt-1",
      metadata: { source: "maxx-checkout" },
      payment_verification: {
        decision: "accepted",
        received_amount_mmk: 10_000,
        verified_at: "2026-11-29T10:00:00.000Z",
        verification_note: "KBZ ref 1234",
        verified_by: "user_1",
      },
    })

    expect(publicOrder).toMatchObject({
      display_id: "MAXX-261129-222222",
      subtotal_mmk: 12_000,
      discount_mmk: 2_000,
      delivery_fee_mmk: 0,
      total_mmk: 10_000,
      items: [{ cart_item_id: "item_1" }],
    })
    expect(publicOrder.payment_verification).toEqual({
      decision: "accepted",
      received_amount_mmk: 10_000,
      verified_at: "2026-11-29T10:00:00.000Z",
      verification_note: "KBZ ref 1234",
    })
    expect(publicOrder).not.toHaveProperty("idempotency_key")
    expect(publicOrder).not.toHaveProperty("metadata")
    expect(JSON.stringify(publicOrder.payment_verification)).not.toContain("user_1")
  })
})

