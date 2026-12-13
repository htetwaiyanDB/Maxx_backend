/// <reference types="jest" />

import releaseExpiredReservations from "../../jobs/release-expired-reservations"
import expireStaleOrders from "../../jobs/expire-stale-orders"

jest.mock("../inventory-reservations", () => {
  const actual = jest.requireActual("../inventory-reservations")
  return {
    ...actual,
    releaseOrderStockReservations: jest.fn(async () => ({ released: 1, reservation_ids: ["res_500"] })),
  }
})

describe("reservation and order paging", () => {
  it("checks orders beyond the first 500 when releasing expired stock", async () => {
    const previous = process.env.STOCK_RESERVATION_ENABLED
    process.env.STOCK_RESERVATION_ENABLED = "true"
    try {
      const orders = Array.from({ length: 501 }, (_, index) => ({
        id: `order_${index}`,
        display_id: `MAXX-${index}`,
        reservation_expires_at: index === 500 ? new Date(0) : null,
        payment_status: "unpaid",
        order_status: "awaiting_payment",
      }))
      const service = {
        listMaxxOrders: jest.fn(async (_filter, options: { take: number; skip: number }) =>
          orders.slice(options.skip, options.skip + options.take)
        ),
        updateMaxxOrders: jest.fn(),
        createMaxxAuditEvents: jest.fn(),
      }
      const container = { resolve: (name: string) => name === "maxx" ? service : { info: jest.fn() } }

      await releaseExpiredReservations(container as any)

      expect(service.listMaxxOrders).toHaveBeenCalledTimes(2)
      expect(service.updateMaxxOrders).toHaveBeenCalledWith(expect.objectContaining({ id: "order_500" }))
    } finally {
      if (previous === undefined) delete process.env.STOCK_RESERVATION_ENABLED
      else process.env.STOCK_RESERVATION_ENABLED = previous
    }
  })

  it("checks orders beyond the first 500 when expiring stale orders", async () => {
    const orders = Array.from({ length: 501 }, (_, index) => ({
      id: `order_${index}`,
      display_id: `MAXX-${index}`,
      created_at: new Date(0),
      payment_status: "unpaid",
      order_status: index === 500 ? "awaiting_payment" : "completed",
    }))
    const service = {
      listMaxxOrders: jest.fn(async (_filter, options: { take: number; skip: number }) =>
        orders.slice(options.skip, options.skip + options.take)
      ),
      updateMaxxOrders: jest.fn(),
      createMaxxAuditEvents: jest.fn(),
    }
    const container = { resolve: (name: string) => name === "maxx" ? service : { info: jest.fn() } }

    await expireStaleOrders(container as any)

    expect(service.listMaxxOrders).toHaveBeenCalledTimes(2)
    expect(service.updateMaxxOrders).toHaveBeenCalledWith(expect.objectContaining({ id: "order_500" }))
  })
})
