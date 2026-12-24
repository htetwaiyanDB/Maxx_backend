/// <reference types="jest" />

import {
  buildStaffOrderActions,
  isMaxxStaffCancelReason,
  isMaxxStaffDeliveryStatus,
  isMaxxStaffFulfillmentStage,
  isMaxxStaffPaymentDecision,
  isMaxxStaffRefundDecision,
  readStaffPaymentMethods,
  staffActionOptions,
  toStaffOrderDetail,
  toStaffTimeline,
} from "../maxx-admin-order-detail"

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: "maxx_order_1",
    display_id: "MAXX-1",
    customer_name: "Htet Wai",
    phone_number: "+959974880709",
    region: "Yangon",
    township: "Mayangone",
    delivery_preference: "bus_gate",
    order_status: "pending",
    payment_status: "unpaid",
    delivery_status: "unfulfilled",
    total_mmk: 189000,
    ...overrides,
  }
}

describe("buildStaffOrderActions", () => {
  it("lets a fresh order be confirmed or cancelled, but not verified yet", () => {
    const actions = buildStaffOrderActions(order())

    expect(actions.confirm_details).toEqual({ allowed: true, reason: null })
    expect(actions.cancel).toEqual({ allowed: true, reason: null })
    // The delivery fee and the instructions come first: they set the total an
    // approval has to match.
    expect(actions.verify_payment).toEqual({ allowed: false, reason: "PAYMENT_INSTRUCTIONS_NOT_SENT" })
    expect(actions.submit_payment_proof).toEqual({ allowed: false, reason: "PAYMENT_INSTRUCTIONS_NOT_SENT" })
  })

  it("opens verification once the instructions were sent", () => {
    const awaitingPayment = buildStaffOrderActions(
      order({ order_status: "awaiting_payment", payment_status: "payment_instructions_sent" })
    )
    expect(awaitingPayment.verify_payment).toEqual({ allowed: true, reason: null })

    const checking = buildStaffOrderActions(
      order({ order_status: "awaiting_payment", payment_status: "verification_pending" })
    )
    expect(checking.verify_payment).toEqual({ allowed: true, reason: null })

    const rejected = buildStaffOrderActions(
      order({ order_status: "awaiting_payment", payment_status: "payment_rejected" })
    )
    expect(rejected.verify_payment).toEqual({ allowed: true, reason: null })
  })

  it("blocks fulfilment until the payment is verified", () => {
    const actions = buildStaffOrderActions(order())

    expect(actions.stage_preparing).toEqual({ allowed: false, reason: "PAYMENT_REQUIRED_BEFORE_FULFILLMENT" })
    expect(actions.stage_packed).toEqual({ allowed: false, reason: "PAYMENT_REQUIRED_BEFORE_FULFILLMENT" })
    expect(actions.dispatch).toEqual({ allowed: false, reason: "PAYMENT_REQUIRED_BEFORE_DISPATCH" })
    expect(actions.update_delivery).toEqual({ allowed: false, reason: "ORDER_NOT_DISPATCHED" })
    expect(actions.resolve_refund).toEqual({ allowed: false, reason: "REFUND_NOT_PENDING" })
  })

  it("walks a paid order through preparing, packing and dispatch", () => {
    const confirmed = buildStaffOrderActions(order({ order_status: "confirmed", payment_status: "paid" }))
    expect(confirmed.stage_preparing).toEqual({ allowed: true, reason: null })
    expect(confirmed.stage_packed).toEqual({ allowed: false, reason: "ORDER_MUST_BE_PREPARING_BEFORE_PACKING" })
    expect(confirmed.dispatch).toEqual({ allowed: false, reason: "ORDER_NOT_READY_FOR_DISPATCH" })
    expect(confirmed.verify_payment).toEqual({ allowed: false, reason: "PAYMENT_ALREADY_VERIFIED" })
    // A paid order must be refunded first; the cancel route answers the same code.
    expect(confirmed.cancel).toEqual({ allowed: false, reason: "REFUND_REQUIRED_BEFORE_CANCELLATION" })

    const preparing = buildStaffOrderActions(order({ order_status: "preparing", payment_status: "paid" }))
    expect(preparing.stage_preparing).toEqual({ allowed: false, reason: "ORDER_ALREADY_PREPARING" })
    expect(preparing.stage_packed).toEqual({ allowed: true, reason: null })

    const packed = buildStaffOrderActions(
      order({ order_status: "packed", payment_status: "paid", delivery_status: "ready_for_dispatch" })
    )
    expect(packed.stage_preparing).toEqual({ allowed: false, reason: "ORDER_ALREADY_PACKED" })
    expect(packed.stage_packed).toEqual({ allowed: false, reason: "ORDER_ALREADY_PACKED" })
    expect(packed.dispatch).toEqual({ allowed: true, reason: null })
    expect(packed.update_delivery).toEqual({ allowed: false, reason: "ORDER_NOT_DISPATCHED" })
  })


  it("allows tracking updates once the order is on its way", () => {
    const dispatched = buildStaffOrderActions(
      order({ order_status: "dispatched", payment_status: "paid", delivery_status: "dispatched" })
    )
    expect(dispatched.update_delivery).toEqual({ allowed: true, reason: null })
    expect(dispatched.dispatch).toEqual({ allowed: false, reason: "ORDER_NOT_READY_FOR_DISPATCH" })
    // Paid, so a cancellation has to go through the refund screen first.
    expect(dispatched.cancel).toEqual({ allowed: false, reason: "REFUND_REQUIRED_BEFORE_CANCELLATION" })

    const atGate = buildStaffOrderActions(
      order({ order_status: "dispatched", payment_status: "paid", delivery_status: "arrived_at_gate" })
    )
    expect(atGate.update_delivery).toEqual({ allowed: true, reason: null })
  })

  it("hands a pending refund to the refund screen only", () => {
    const actions = buildStaffOrderActions(
      order({ order_status: "returned", payment_status: "refund_pending", delivery_status: "delivered" })
    )
    expect(actions.resolve_refund).toEqual({ allowed: true, reason: null })
    expect(actions.verify_payment).toEqual({ allowed: false, reason: "PAYMENT_ALREADY_SETTLED" })
    expect(actions.cancel).toEqual({ allowed: false, reason: "ORDER_ALREADY_RETURNED" })
  })

  it("leaves a cancelled or expired order alone", () => {
    const cancelled = buildStaffOrderActions(order({ order_status: "cancelled" }))
    expect(cancelled.confirm_details).toEqual({ allowed: false, reason: "ORDER_NOT_AWAITING_CONFIRMATION" })
    expect(cancelled.verify_payment).toEqual({ allowed: false, reason: "ORDER_CANCELLED" })
    expect(cancelled.submit_payment_proof).toEqual({ allowed: false, reason: "ORDER_CANCELLED" })
    expect(cancelled.cancel).toEqual({ allowed: false, reason: "ORDER_CANNOT_BE_CANCELLED" })

    const expired = buildStaffOrderActions(order({ order_status: "expired" }))
    expect(expired.cancel).toEqual({ allowed: false, reason: "ORDER_ALREADY_EXPIRED" })
  })

  it("stops offering confirmation once the order moved on", () => {
    const awaiting = buildStaffOrderActions(order({ order_status: "awaiting_customer_confirmation" }))
    expect(awaiting.confirm_details).toEqual({ allowed: true, reason: null })

    const awaitingPayment = buildStaffOrderActions(order({ order_status: "awaiting_payment" }))
    expect(awaitingPayment.confirm_details).toEqual({ allowed: false, reason: "ORDER_NOT_AWAITING_CONFIRMATION" })
  })

describe("toStaffOrderDetail", () => {
  it("projects the row the detail screen renders", () => {
    const detail = toStaffOrderDetail({
      ...order(),
      customer_id: "cus_1",
      subtotal_mmk: "200000",
      discount_mmk: 11000,
      delivery_fee_mmk: 0,
      voucher_code: "MAX10",
      delivery_details: { bus_gate_name: "Aung Mingalar", receiver_name: "Htet Wai" },
      items_snapshot: [{ title: "Engine oil", quantity: 2, unit_price_mmk: 94500, line_total_mmk: 189000 }],
      payment_evidence: [{ media: ["/static/proof.jpg"], claimed_amount_mmk: 189000 }],
      payment_verification: { decision: "approve", received_amount_mmk: 189000 },
      created_at: "2026-12-02T04:43:00.000Z",
      updated_at: new Date("2026-12-02T05:00:00.000Z"),
    })

    expect(detail).toMatchObject({
      id: "maxx_order_1",
      display_id: "MAXX-1",
      customer_id: "cus_1",
      subtotal_mmk: 200000,
      discount_mmk: 11000,
      total_mmk: 189000,
      voucher_code: "MAX10",
      item_count: 2,
      created_at: "2026-12-02T04:43:00.000Z",
      updated_at: "2026-12-02T05:00:00.000Z",
    })
    expect(detail.items).toHaveLength(1)
    expect(detail.items[0]).toMatchObject({ title: "Engine oil", quantity: 2, line_total_mmk: 189000 })
    expect(detail.delivery_details).toEqual({ bus_gate_name: "Aung Mingalar", receiver_name: "Htet Wai" })
    expect(detail.payment_verification).toEqual({ decision: "approve", received_amount_mmk: 189000 })
    expect(detail.payment_evidence).toHaveLength(1)
    expect(detail.allowed_actions.confirm_details.allowed).toBe(true)
  })

  it("keeps a blank json column as null instead of an empty object", () => {
    const detail = toStaffOrderDetail(order())

    expect(detail.delivery_details).toBeNull()
    expect(detail.dispatch_details).toBeNull()
    expect(detail.delivery_tracking).toBeNull()
    expect(detail.payment_verification).toBeNull()
    expect(detail.payment_evidence).toBeNull()
    expect(detail.items).toEqual([])
    expect(detail.item_count).toBe(0)
  })
})

describe("toStaffTimeline", () => {
  it("returns every audit row, newest first", () => {
    const timeline = toStaffTimeline([
      {
        id: "evt_1",
        action: "order.created",
        actor_id: null,
        metadata: { occurred_at: "2026-12-02T04:00:00.000Z", after: { order_status: "pending" } },
      },
      {
        id: "evt_2",
        action: "payment.verified",
        actor_id: "user_1",
        metadata: {
          occurred_at: "2026-12-02T06:00:00.000Z",
          after: { payment_status: "paid" },
          reason: "approve",
        },
      },
    ])

    expect(timeline.map((entry) => entry.id)).toEqual(["evt_2", "evt_1"])
    expect(timeline[0]).toEqual({
      id: "evt_2",
      action: "payment.verified",
      actor_id: "user_1",
      occurred_at: "2026-12-02T06:00:00.000Z",
      reason: "approve",
      changes: { payment_status: "paid" },
    })
  })

  it("keeps a row without a timestamp at the end and skips a row without an action", () => {
    const timeline = toStaffTimeline([
      { id: "undated", action: "order.packed" },
      { id: "no-action", created_at: "2026-12-02T05:00:00.000Z" },
      { id: "dated", action: "order.created", created_at: "2026-12-02T04:00:00.000Z" },
      null,
    ])

    expect(timeline.map((entry) => entry.id)).toEqual(["dated", "undated"])
    expect(timeline[1]).toMatchObject({ occurred_at: null, reason: null, changes: null })
  })
})


describe("readStaffPaymentMethods", () => {
  it("explains a missing or broken configuration instead of an empty picker", () => {
    expect(readStaffPaymentMethods(undefined)).toEqual({ methods: [], error: "PAYMENT_METHODS_NOT_CONFIGURED" })
    expect(readStaffPaymentMethods("  ")).toEqual({ methods: [], error: "PAYMENT_METHODS_NOT_CONFIGURED" })
    expect(readStaffPaymentMethods("{not json")).toEqual({ methods: [], error: "INVALID_PAYMENT_INSTRUCTIONS_CONFIG" })
    expect(readStaffPaymentMethods('{"id":"kbz"}')).toEqual({ methods: [], error: "INVALID_PAYMENT_INSTRUCTIONS_CONFIG" })
    expect(readStaffPaymentMethods("[]")).toEqual({ methods: [], error: "PAYMENT_METHODS_NOT_CONFIGURED" })
  })

  it("reads string and object entries, dropping duplicates and blanks", () => {
    const raw = JSON.stringify([
      "kbz",
      { id: "wave", account_name: "MaxX 09-748-807-009" },
      { label: "no id here" },
      { id: "kbz", name: "duplicate" },
      42,
    ])

    expect(readStaffPaymentMethods(raw)).toEqual({
      methods: [
        { id: "kbz", label: "kbz" },
        { id: "wave", label: "MaxX 09-748-807-009" },
      ],
      error: null,
    })
  })
})

describe("staff guard helpers", () => {
  it("accepts exactly the values the action routes accept", () => {
    expect(isMaxxStaffCancelReason("customer_requested")).toBe(true)
    expect(isMaxxStaffCancelReason("because")).toBe(false)
    expect(isMaxxStaffPaymentDecision("partial")).toBe(true)
    expect(isMaxxStaffPaymentDecision("partially_paid")).toBe(false)
    expect(isMaxxStaffFulfillmentStage("packed")).toBe(true)
    expect(isMaxxStaffFulfillmentStage("dispatched")).toBe(false)
    expect(isMaxxStaffDeliveryStatus("arrived_at_gate")).toBe(true)
    expect(isMaxxStaffDeliveryStatus("unfulfilled")).toBe(false)
    expect(isMaxxStaffRefundDecision("refund_failed")).toBe(true)
    expect(isMaxxStaffRefundDecision("refund_pending")).toBe(false)
  })

  it("ships the picker options the dashboard renders", () => {
    expect(staffActionOptions()).toEqual({
      cancel_reasons: ["no_stock", "no_payment", "no_customer_response", "customer_requested", "other"],
      payment_decisions: ["approve", "reject", "partial", "overpaid", "disputed"],
      fulfillment_stages: ["preparing", "packed"],
      delivery_statuses: [
        "in_transit",
        "arrived_at_gate",
        "ready_for_collection",
        "delivered",
        "delivered_collected",
        "failed",
        "completed",
      ],
      refund_decisions: ["refunded", "refund_failed"],
      delivery_preferences: ["direct_delivery", "bus_gate", "consult"],
    })
  })
})

})
