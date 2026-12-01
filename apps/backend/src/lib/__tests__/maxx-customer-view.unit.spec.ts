/// <reference types="jest" />

import {
  buildCustomerTimeline,
  buildPhoneLookupCandidates,
  MAXX_TIMELINE_STAGES,
  MAXX_VERIFICATION_LABELS,
  maskPhoneNumber,
  motorcycleModelMatchesSearch,
  slugifyMaxxValue,
  toCompatibilityView,
  toCustomerOrderDetail,
  toMotorcycleModelView,
  toOrderSummary,
  toTrackedOrder,
} from "../maxx-customer-view"

const ORDER = {
  id: "maxx_order_1",
  display_id: "MAXX-20261130-0001",
  customer_id: "cus_1",
  customer_name: "Aung Aung",
  phone_number: "+95974880709",
  region: "Yangon",
  township: "Hlaing",
  delivery_preference: "bus_gate",
  order_status: "dispatched",
  payment_status: "paid",
  delivery_status: "in_transit",
  subtotal_mmk: 50000,
  discount_mmk: 5000,
  delivery_fee_mmk: 2000,
  total_mmk: 47000,
  delivery_details: {
    street: "No 12, Baho Road",
    ward: "Ward 4",
    receiver_name: "Aung Aung",
    receiver_phone: "+959111111111",
    bus_gate_name: "Aung Mingalar",
  },
  dispatch_details: {
    transport_company: "Shwe Mandalar",
    bus_gate: "Aung Mingalar",
    waybill_number: "WB-77",
    consignment_receipt_image_url: "https://cdn.local/receipt.jpg",
    dispatched_by_staff_id: "staff_9",
    receiver_phone: "+959111111111",
    dispatched_at: "2026-11-30T03:00:00.000Z",
  },
  items_snapshot: [
    {
      product_id: "prod_1",
      variant_id: "variant_1",
      title: "Brake pad",
      variant_title: "Front",
      thumbnail: "https://cdn.local/pad.jpg",
      quantity: 2,
      unit_price_mmk: 15000,
      line_total_mmk: 30000,
    },
    {
      product_id: "prod_2",
      variant_id: "variant_2",
      title: "Chain lube",
      quantity: 5,
      unit_price_mmk: 4000,
      line_total_mmk: 20000,
    },
  ],
  created_at: "2026-11-29T10:00:00.000Z",
  updated_at: "2026-11-30T03:00:00.000Z",
}

describe("maskPhoneNumber", () => {
  it("keeps the first three and the last three characters", () => {
    expect(maskPhoneNumber("+95974880709")).toBe("+95******709")
  })

  it("returns null for a missing number and hides short values entirely", () => {
    expect(maskPhoneNumber(undefined)).toBeNull()
    expect(maskPhoneNumber("")).toBeNull()
    expect(maskPhoneNumber("12345")).toBe("*****")
  })
})

describe("buildPhoneLookupCandidates", () => {
  it("offers every rendering of the same Myanmar number", () => {
    const candidates = buildPhoneLookupCandidates("09 748 807 09")

    expect(candidates).toContain("+95974880709")
    expect(candidates).toContain("95974880709")
    expect(candidates).toContain("0974880709")
    expect(candidates).toContain("974880709")
    expect(candidates).not.toContain("+0974880709")
  })

  it("drops values that are not phone numbers", () => {
    expect(buildPhoneLookupCandidates("")).toEqual([])
    expect(buildPhoneLookupCandidates("not-a-number")).toEqual([])
    expect(buildPhoneLookupCandidates(undefined)).toEqual([])
  })

describe("buildCustomerTimeline", () => {
  it("maps audit actions onto the customer stages in chronological order", () => {
    const timeline = buildCustomerTimeline([
      { action: "order.preparing", created_at: "2026-11-29T12:00:00.000Z", metadata: {} },
      { action: "order.created", created_at: "2026-11-29T10:00:00.000Z", metadata: {} },
      { action: "order.dispatched", created_at: "2026-11-30T03:00:00.000Z", metadata: {} },
    ])

    expect(timeline.map((event) => event.stage)).toEqual([
      "order_received",
      "preparing",
      "handed_to_transport",
    ])
  })

  it("keeps only stages the storefront can render", () => {
    const timeline = buildCustomerTimeline([
      { action: "order.created", created_at: "2026-11-29T10:00:00.000Z" },
      { action: "inventory.released", created_at: "2026-11-29T11:00:00.000Z" },
      { action: "payment.refund_failed", created_at: "2026-11-29T12:00:00.000Z" },
    ])

    expect(timeline).toHaveLength(1)
    expect(MAXX_TIMELINE_STAGES).toContain(timeline[0].stage)
    expect(buildCustomerTimeline([{ action: "inventory.released" }])).toEqual([])
  })

  it("turns each payment.verified outcome into its own stage", () => {
    const stageFor = (paymentStatus: string) =>
      buildCustomerTimeline([
        {
          action: "payment.verified",
          created_at: "2026-11-29T12:00:00.000Z",
          metadata: { after: { payment_status: paymentStatus } },
        },
      ])[0]?.stage

    expect(stageFor("paid")).toBe("payment_confirmed")
    expect(stageFor("payment_rejected")).toBe("waiting_for_payment")
    expect(stageFor("verification_pending")).toBe("payment_checking")
  })

  it("shows the cancellation reason and truncates a long one", () => {
    const [short] = buildCustomerTimeline([
      {
        action: "order.cancelled",
        created_at: "2026-11-29T12:00:00.000Z",
        metadata: { reason: "customer_requested" },
      },
    ])
    expect(short.note).toBe("customer_requested")

    const [long] = buildCustomerTimeline([
      {
        action: "order.cancelled",
        created_at: "2026-11-29T12:00:00.000Z",
        metadata: { reason: "x".repeat(200) },
      },
    ])
    expect(long.note).toHaveLength(121)
    expect(long.note?.endsWith("…")).toBe(true)
  })

  it("puts events without a timestamp last instead of dropping them", () => {
    const timeline = buildCustomerTimeline([
      { action: "order.packed" },
      { action: "order.created", created_at: "2026-11-29T10:00:00.000Z" },
    ])

    expect(timeline.map((event) => event.stage)).toEqual(["order_received", "ready_for_dispatch"])
    expect(timeline[1].occurred_at).toBeNull()
  })
})

})

describe("toOrderSummary", () => {
  it("counts units, previews the item lines and mirrors the status keys", () => {
    const summary = toOrderSummary({ ...ORDER, order_status: "cancelled" })

    expect(summary.item_count).toBe(7)
    expect(summary.items_preview).toHaveLength(2)
    expect(summary.total_mmk).toBe(47000)
    expect(summary.total_amount).toBe(47000)
    expect(summary.status).toBe("cancelled")
    expect(summary.fulfillment_stage).toBe("in_transit")
    expect(summary.is_open).toBe(false)
    expect(summary.currency_code).toBe("mmk")
  })

  it("omits the address, the phone number and the dispatch details", () => {
    const summary = toOrderSummary(ORDER) as Record<string, unknown>

    expect(summary.customer_name).toBeUndefined()
    expect(summary.phone_number).toBeUndefined()
    expect(summary.shipping_address).toBeUndefined()
    expect(summary.dispatch_details).toBeUndefined()
  })
})

describe("toTrackedOrder", () => {
  it("exposes the parcel details with a masked phone number", () => {
    const tracked = toTrackedOrder(ORDER, [
      { action: "order.dispatched", created_at: "2026-11-30T03:00:00.000Z" },
    ])

    expect(tracked.masked_phone).toBe("+95******709")
    expect(tracked.destination_region).toBe("Yangon")
    expect(tracked.destination_township).toBe("Hlaing")
    expect(tracked.status).toBe("dispatched")
    expect(tracked.dispatch_details?.waybill_number).toBe("WB-77")
    expect(tracked.dispatch_details?.consignment_receipt_image_url).toBe(
      "https://cdn.local/receipt.jpg"
    )
    expect(tracked.timeline).toHaveLength(1)
    expect(tracked.updated_at).toBe("2026-11-30T03:00:00.000Z")
  })

  it("never reveals the customer, the street address or the receiver's phone", () => {
    const serialized = JSON.stringify(toTrackedOrder(ORDER))

    expect(serialized).not.toContain("Aung Aung")
    expect(serialized).not.toContain("+95974880709")
    expect(serialized).not.toContain("Baho Road")
    expect(serialized).not.toContain("Ward 4")
    expect(serialized).not.toContain("+959111111111")
    expect(serialized).not.toContain("staff_9")
  })
})

describe("toCustomerOrderDetail", () => {
  it("returns the checkout payload plus the address, pricing aliases and timeline", () => {
    const detail = toCustomerOrderDetail(ORDER, [
      { action: "order.created", created_at: "2026-11-29T10:00:00.000Z" },
      { action: "order.preparing", created_at: "2026-11-29T12:00:00.000Z" },
    ])

    expect(detail.phone_number).toBe("+95974880709")
    expect(detail.masked_phone).toBe("+95******709")
    expect(detail.shipping_address.street).toBe("No 12, Baho Road")
    expect(detail.shipping_address.receiver_name).toBe("Aung Aung")
    expect(detail.subtotal).toBe(50000)
    expect(detail.shipping_fee).toBe(2000)
    expect(detail.discount_amount).toBe(5000)
    expect(detail.total_amount).toBe(47000)
    expect(detail.item_count).toBe(7)
    expect(detail.timeline.map((event) => event.stage)).toEqual(["order_received", "preparing"])
  })

  it("returns null dispatch details when the order has not been dispatched", () => {
    const detail = toCustomerOrderDetail({ ...ORDER, dispatch_details: null })

    expect(detail.dispatch_details).toBeNull()
  })
})


describe("slugifyMaxxValue", () => {
  it("builds a url-safe slug", () => {
    expect(slugifyMaxxValue("Wave 125 S")).toBe("wave-125-s")
    expect(slugifyMaxxValue("  Honda---Dream ")).toBe("honda-dream")
  })

  it("returns an empty string when nothing survives transliteration", () => {
    expect(slugifyMaxxValue("ဟွန်ဒါ")).toBe("")
    expect(slugifyMaxxValue(undefined)).toBe("")
  })
})

describe("toMotorcycleModelView", () => {
  const brand = { id: "mbrand_1", name: "Honda", slug: "honda" }

  it("derives the year range and slug from the model year", () => {
    const view = toMotorcycleModelView(
      { id: "mmodel_1", brand_id: "mbrand_1", name: "Wave 125", model_year: 2020 },
      brand
    )

    expect(view.brand_name).toBe("Honda")
    expect(view.year_from).toBe(2020)
    expect(view.year_to).toBe(2020)
    expect(view.slug).toBe("honda-wave-125-2020")
    expect(view.engine_cc).toBeNull()
    expect(view.is_active).toBe(true)
  })

  it("prefers the year range and engine size staff kept in metadata", () => {
    const view = toMotorcycleModelView(
      {
        id: "mmodel_2",
        brand_id: "mbrand_1",
        name: "Wave 125",
        model_year: 2020,
        is_active: false,
        metadata: { year_from: 2018, year_to: 2022, engine_cc: 125, slug: "honda-wave-125" },
      },
      brand
    )

    expect(view.year_from).toBe(2018)
    expect(view.year_to).toBe(2022)
    expect(view.engine_cc).toBe(125)
    expect(view.slug).toBe("honda-wave-125")
    expect(view.is_active).toBe(false)
  })

  it("falls back to the id when the name has no latin characters", () => {
    const view = toMotorcycleModelView(
      { id: "mmodel_3", brand_id: "mbrand_1", name: "ဝေ့ ၁၂၅", model_year: 2019 },
      brand
    )

    expect(view.name).toBe("ဝေ့ ၁၂၅")
    expect(view.slug).toBe("honda-mmodel-3-2019")
  })
})

describe("motorcycleModelMatchesSearch", () => {
  const model = { name: "Wave 125", name_my: "ဝေ့ ၁၂၅", name_en: "Wave 125" }
  const brand = { name: "Honda" }

  it("matches either script, the brand name and an empty query", () => {
    expect(motorcycleModelMatchesSearch(model, brand, "wave")).toBe(true)
    expect(motorcycleModelMatchesSearch(model, brand, "ဝေ့")).toBe(true)
    expect(motorcycleModelMatchesSearch(model, brand, "honda")).toBe(true)
    expect(motorcycleModelMatchesSearch(model, brand, "   ")).toBe(true)
  })

  it("rejects a model that does not contain the query", () => {
    expect(motorcycleModelMatchesSearch(model, brand, "raider")).toBe(false)
  })
})

describe("toCompatibilityView", () => {
  const brand = { id: "mbrand_1", name: "Honda" }
  const model = { id: "mmodel_1", name: "Wave 125" }

  it("labels an unchecked fitment as confirm with the shop", () => {
    const view = toCompatibilityView(
      { id: "compat_1", product_id: "prod_1", brand_id: "mbrand_1", model_id: "mmodel_1" },
      brand,
      model
    )

    expect(view.is_guaranteed).toBe(false)
    expect(view.verification_code).toBe("confirm_with_shop")
    expect(view.verification_label).toBe(MAXX_VERIFICATION_LABELS.confirm_with_shop)
    expect(view.verification_label).toBe("ဆိုင်နှင့် အတည်ပြုပါ")
    expect(view.model_name).toBe("Wave 125")
    expect(view.motorcycle_model_id).toBe("mmodel_1")
    expect(view.motorcycle_model_name).toBe("Wave 125")
  })

  it("labels a checked fitment as guaranteed", () => {
    const view = toCompatibilityView(
      {
        id: "compat_2",
        product_id: "prod_1",
        brand_id: "mbrand_1",
        model_id: null,
        year_from: 2018,
        year_to: 2020,
        is_guaranteed: true,
      },
      brand
    )

    expect(view.is_guaranteed).toBe(true)
    expect(view.verification_label).toBe(MAXX_VERIFICATION_LABELS.guaranteed)
    expect(view.model_id).toBeNull()
    expect(view.year_from).toBe(2018)
    expect(view.year_to).toBe(2020)
    expect(view.notes).toBeNull()
  })
})

