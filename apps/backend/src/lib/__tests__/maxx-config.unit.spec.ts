/// <reference types="jest" />

import { assertMaxxRuntimeConfig, readMaxxRuntimeConfig, validateMaxxRuntimeConfig } from "../maxx-config"

const baseEnv = {
  MAXX_STOCK_LOCATION_ID: "loc_myanmar",
  STOCK_RESERVATION_ENABLED: "true",
  STOCK_RESERVATION_TTL_MINUTES: "120",
  MAXX_APPLY_TIER_PRICING: "true",
  MAXX_CANCELLABLE_ORDER_STATUSES: "pending, awaiting_customer_confirmation",
  ORDER_CONFIRMATION_EXPIRY_HOURS: "12",
  ORDER_PAYMENT_EXPIRY_HOURS: "36",
}

describe("readMaxxRuntimeConfig", () => {
  it("reads the values checkout depends on", () => {
    expect(readMaxxRuntimeConfig(baseEnv)).toEqual({
      stockReservationEnabled: true,
      reservationTtlMinutes: 120,
      stockLocationId: "loc_myanmar",
      applyTierPricing: true,
      cancellableOrderStatuses: ["pending", "awaiting_customer_confirmation"],
      orderConfirmationExpiryHours: 12,
      orderPaymentExpiryHours: 36,
    })
  })

  it("falls back to safe defaults when the environment is empty", () => {
    const config = readMaxxRuntimeConfig({})
    expect(config.stockReservationEnabled).toBe(false)
    expect(config.applyTierPricing).toBe(false)
    expect(config.stockLocationId).toBeNull()
    expect(config.reservationTtlMinutes).toBe(60)
    expect(config.orderConfirmationExpiryHours).toBe(24)
    expect(config.orderPaymentExpiryHours).toBe(48)
    expect(config.cancellableOrderStatuses).toEqual(["pending", "awaiting_customer_confirmation"])
  })

  it("treats blank and nonsense numbers as unset instead of zero", () => {
    const config = readMaxxRuntimeConfig({
      STOCK_RESERVATION_TTL_MINUTES: "  ",
      ORDER_CONFIRMATION_EXPIRY_HOURS: "soon",
      ORDER_PAYMENT_EXPIRY_HOURS: "-5",
    })
    expect(config.reservationTtlMinutes).toBe(60)
    expect(config.orderConfirmationExpiryHours).toBe(24)
    expect(config.orderPaymentExpiryHours).toBe(48)
  })

  it("trims the stock location id", () => {
    expect(readMaxxRuntimeConfig({ MAXX_STOCK_LOCATION_ID: "  loc_1  " }).stockLocationId).toBe("loc_1")
    expect(readMaxxRuntimeConfig({ MAXX_STOCK_LOCATION_ID: "   " }).stockLocationId).toBeNull()
  })
})

describe("validateMaxxRuntimeConfig", () => {
  it("accepts a complete configuration", () => {
    expect(validateMaxxRuntimeConfig(readMaxxRuntimeConfig(baseEnv))).toEqual([])
  })

  it("rejects reservations without a stock location", () => {
    const problems = validateMaxxRuntimeConfig(
      readMaxxRuntimeConfig({ STOCK_RESERVATION_ENABLED: "true" })
    )
    expect(problems.join(" ")).toContain("MAXX_STOCK_LOCATION_NOT_CONFIGURED")
  })

  it("does not require a location while reservations are off", () => {
    expect(validateMaxxRuntimeConfig(readMaxxRuntimeConfig({ STOCK_RESERVATION_ENABLED: "false" }))).toEqual([])
  })

  it("rejects a cancellable status the order lifecycle never produces", () => {
    const problems = validateMaxxRuntimeConfig(
      readMaxxRuntimeConfig({ ...baseEnv, MAXX_CANCELLABLE_ORDER_STATUSES: "pending,cancelledd" })
    )
    expect(problems.join(" ")).toContain("MAXX_CANCELLABLE_ORDER_STATUSES_INVALID")
    expect(problems.join(" ")).toContain("cancelledd")
  })
})

describe("assertMaxxRuntimeConfig", () => {
  it("returns the config when nothing is wrong", () => {
    expect(assertMaxxRuntimeConfig(baseEnv).reservationTtlMinutes).toBe(120)
  })

  it("throws one error listing every problem", () => {
    expect(() =>
      assertMaxxRuntimeConfig({ STOCK_RESERVATION_ENABLED: "true", MAXX_CANCELLABLE_ORDER_STATUSES: "nope" })
    ).toThrow(/MAXX_STOCK_LOCATION_NOT_CONFIGURED[\s\S]*MAXX_CANCELLABLE_ORDER_STATUSES_INVALID/)
  })
})
