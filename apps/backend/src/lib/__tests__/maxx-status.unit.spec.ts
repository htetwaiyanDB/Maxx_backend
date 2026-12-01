/// <reference types="jest" />

import {
  assertMaxxStatusChanges,
  isMaxxAfterSalesCaseType,
  isMaxxAfterSalesStatus,
  isMaxxDeliveryStatus,
  isMaxxOrderStatus,
  isMaxxPaymentStatus,
  MAXX_AFTER_SALES_CASE_TYPES,
  MAXX_AFTER_SALES_STATUSES,
  MAXX_DELIVERY_STATUSES,
  MAXX_ORDER_STATUSES,
  MAXX_PAYMENT_STATUSES,
} from "../maxx-status"

describe("status guards", () => {
  it("accepts every documented order status", () => {
    for (const status of MAXX_ORDER_STATUSES) expect(isMaxxOrderStatus(status)).toBe(true)
  })

  it("accepts every documented payment, delivery and after-sales value", () => {
    for (const status of MAXX_PAYMENT_STATUSES) expect(isMaxxPaymentStatus(status)).toBe(true)
    for (const status of MAXX_DELIVERY_STATUSES) expect(isMaxxDeliveryStatus(status)).toBe(true)
    for (const status of MAXX_AFTER_SALES_STATUSES) expect(isMaxxAfterSalesStatus(status)).toBe(true)
    for (const type of MAXX_AFTER_SALES_CASE_TYPES) expect(isMaxxAfterSalesCaseType(type)).toBe(true)
  })

  it("rejects unknown or non-string values", () => {
    expect(isMaxxOrderStatus("deliverd")).toBe(false)
    expect(isMaxxOrderStatus("")).toBe(false)
    expect(isMaxxOrderStatus(undefined)).toBe(false)
    expect(isMaxxOrderStatus(null)).toBe(false)
    expect(isMaxxOrderStatus(7)).toBe(false)
    expect(isMaxxPaymentStatus("Paid")).toBe(false)
    expect(isMaxxDeliveryStatus("shipped")).toBe(false)
    expect(isMaxxAfterSalesStatus("resolved")).toBe(false)
    expect(isMaxxAfterSalesCaseType("other")).toBe(false)
  })
})

describe("assertMaxxStatusChanges", () => {
  it("allows a payload that only touches non-status fields", () => {
    expect(() => assertMaxxStatusChanges({ cancelled_reason: "customer_requested" })).not.toThrow()
    expect(() => assertMaxxStatusChanges({})).not.toThrow()
  })

  it("allows a valid status transition", () => {
    expect(() =>
      assertMaxxStatusChanges({ order_status: "dispatched", delivery_status: "dispatched" })
    ).not.toThrow()
  })

  it("rejects a misspelled status with a field-specific code", () => {
    expect(() => assertMaxxStatusChanges({ order_status: "dispatchedd" })).toThrow("MAXX_INVALID_ORDER_STATUS")
    expect(() => assertMaxxStatusChanges({ payment_status: "recieved" })).toThrow("MAXX_INVALID_PAYMENT_STATUS")
    expect(() => assertMaxxStatusChanges({ delivery_status: "in-transit" })).toThrow(
      "MAXX_INVALID_DELIVERY_STATUS"
    )
  })

  it("rejects the first invalid status even when others are valid", () => {
    expect(() =>
      assertMaxxStatusChanges({ order_status: "confirmed", payment_status: "unpaid", delivery_status: "lost" })
    ).toThrow("MAXX_INVALID_DELIVERY_STATUS")
  })
})
