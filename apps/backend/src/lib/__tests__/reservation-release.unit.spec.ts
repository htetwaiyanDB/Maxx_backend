/// <reference types="jest" />

import { releaseOrderStockReservations } from "../inventory-reservations"

describe("releaseOrderStockReservations", () => {
  it("finds the order's reservations beyond the first 500 rows", async () => {
    const reservations = Array.from({ length: 501 }, (_, index) => ({
      id: `res_${index}`,
      metadata: { maxx_order_id: index === 500 ? "order_target" : "order_other" },
    }))
    const inventory = {
      listReservationItems: jest.fn(async (_filter, options: { take: number; skip: number }) =>
        reservations.slice(options.skip, options.skip + options.take)
      ),
      deleteReservationItems: jest.fn(),
    }
    const container = { resolve: () => inventory }

    const result = await releaseOrderStockReservations(container as never, "order_target")

    expect(inventory.listReservationItems).toHaveBeenCalledTimes(2)
    expect(inventory.deleteReservationItems).toHaveBeenCalledWith(["res_500"])
    expect(result).toEqual({ released: 1, reservation_ids: ["res_500"] })
  })
})
