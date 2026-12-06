/// <reference types="jest" />

import { GET } from "../../api/admin/maxx/reports/orders-csv/route"
import { requireStaff } from "../../api/admin/maxx/helpers"

jest.mock("../../api/admin/maxx/helpers", () => ({
  requireStaff: jest.fn(() => "staff_1"),
}))

describe("MaxX order CSV export", () => {
  it("lets order staff export every matching row regardless of table pagination", async () => {
    const orders = Array.from({ length: 501 }, (_, index) => ({
      display_id: `MAXX-${index}`,
      customer_name: index === 0 ? "  =HYPERLINK(\"bad\")" : "Customer",
    }))
    const listMaxxOrders = jest.fn(async (_filter, options: { take: number; skip: number }) =>
      orders.slice(options.skip, options.skip + options.take)
    )
    const req = {
      query: { limit: "10", offset: "20", order_status: "pending" },
      scope: { resolve: () => ({ listMaxxOrders }) },
    }
    const res = { setHeader: jest.fn(), send: jest.fn() }

    await GET(req as never, res as never)

    expect(requireStaff).toHaveBeenCalledWith(req, res, "ORDER")
    expect(listMaxxOrders).toHaveBeenCalledTimes(2)
    expect(listMaxxOrders.mock.calls.map(([, options]) => [options.take, options.skip])).toEqual([
      [500, 0],
      [500, 500],
    ])
    const csv = res.send.mock.calls[0][0] as string
    expect(csv.split("\r\n")).toHaveLength(502)
    expect(csv).toContain('"\'  =HYPERLINK(')
    expect(csv).toContain('"MAXX-500"')
  })
})
