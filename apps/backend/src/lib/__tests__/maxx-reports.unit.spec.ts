/// <reference types="jest" />

import { GET as getOrdersReport } from "../../api/admin/maxx/reports/route"
import { GET as getDocsExport } from "../../api/docs/maxx/export/route"
import { requireStaff } from "../../api/admin/maxx/helpers"

jest.mock("../../api/admin/maxx/helpers", () => ({
  requireStaff: jest.fn(() => "staff_1"),
}))

describe("MaxX reports", () => {
  it("counts every order and applies the date range to status totals", async () => {
    const orders = Array.from({ length: 501 }, (_, index) => ({
      created_at: index === 500 ? "2026-12-02T10:00:00.000Z" : "2026-12-01T10:00:00.000Z",
      order_status: "completed",
      payment_status: "paid",
      delivery_status: "delivered",
      total_mmk: 100,
    }))
    const listMaxxOrders = jest.fn(async (
      filter: { created_at?: { $gte?: Date; $lte?: Date } },
      options: { take: number; skip: number }
    ) => orders.filter((order) => {
      const created = new Date(order.created_at)
      return (!filter.created_at?.$gte || created >= filter.created_at.$gte) &&
        (!filter.created_at?.$lte || created <= filter.created_at.$lte)
    }).slice(options.skip, options.skip + options.take))
    const req = {
      query: { from: "2026-12-02T00:00:00.000Z", to: "2026-12-03T00:00:00.000Z" },
      scope: { resolve: () => ({ listMaxxOrders }) },
    }
    const res = { json: jest.fn(), status: jest.fn() }

    await getOrdersReport(req as never, res as never)

    expect(requireStaff).toHaveBeenCalledWith(req, res)
    expect(listMaxxOrders).toHaveBeenCalledTimes(3)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      orders_loaded: 1,
      order_status_counts: { completed: 1 },
      payment_status_counts: { paid: 1 },
      sales: { order_count: 1, paid_order_count: 1, paid_total_mmk: 100 },
    }))
  })

  it("exports the OpenAPI CSV without requesting its own public URL", async () => {
    const req = { query: { format: "csv" } }
    const res = { setHeader: jest.fn(), send: jest.fn() }

    await getDocsExport(req as never, res as never)

    expect(res.setHeader).toHaveBeenCalledWith("content-type", "text/csv; charset=utf-8")
    expect(res.send.mock.calls[0][0]).toContain('"GET","/admin/maxx/reports/orders-csv"')
  })
})
