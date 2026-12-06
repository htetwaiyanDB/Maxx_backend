/// <reference types="jest" />

import {
  adminOrderExportOptions,
  parseAdminOrderListQuery,
  toAdminOrderRow,
} from "../maxx-admin-orders"

function expectQuery(query: Record<string, unknown>, options?: Parameters<typeof parseAdminOrderListQuery>[1]) {
  const parsed = parseAdminOrderListQuery(query, options)
  if (!parsed.ok) throw new Error(`expected a parsed query, got ${parsed.code}`)
  return parsed.query
}

function expectCode(query: Record<string, unknown>, code: string, options?: Parameters<typeof parseAdminOrderListQuery>[1]) {
  expect(parseAdminOrderListQuery(query, options)).toEqual({ ok: false, code })
}

describe("parseAdminOrderListQuery", () => {
  it("defaults to the newest page of twenty orders", () => {
    expect(expectQuery({})).toEqual({
      filter: {},
      take: 20,
      skip: 0,
      order: { created_at: "DESC", id: "DESC" },
    })
  })

  it("accepts a comma separated and a repeated status filter", () => {
    expect(expectQuery({ order_status: "confirmed,preparing" }).filter).toEqual({
      order_status: ["confirmed", "preparing"],
    })
    expect(expectQuery({ payment_status: ["paid", "unpaid"] }).filter).toEqual({
      payment_status: ["paid", "unpaid"],
    })
  })

  it("drops duplicates so the query key stays stable", () => {
    expect(expectQuery({ delivery_status: "delivered,delivered" }).filter).toEqual({
      delivery_status: ["delivered"],
    })
  })

  it("rejects a status the state machine does not know", () => {
    expectCode({ order_status: "shipped" }, "INVALID_ORDER_STATUS_FILTER")
    expectCode({ payment_status: "partially_paid" }, "INVALID_PAYMENT_STATUS_FILTER")
    expectCode({ delivery_status: "on_the_way" }, "INVALID_DELIVERY_STATUS_FILTER")
  })

  it("validates the page size and the offset", () => {
    expectCode({ limit: "0" }, "INVALID_LIMIT")
    expectCode({ limit: "101" }, "INVALID_LIMIT")
    expectCode({ limit: "ten" }, "INVALID_LIMIT")
    expectCode({ offset: "-1" }, "INVALID_OFFSET")
    expect(expectQuery({ limit: "50", offset: "100" })).toMatchObject({ take: 50, skip: 100 })
  })

  it("widens a date-only upper bound to the end of that day", () => {
    const query = expectQuery({ from: "2026-12-01", to: "2026-12-01" })
    expect(query.filter.created_at).toEqual({
      $gte: new Date("2026-12-01"),
      $lte: new Date("2026-12-01T23:59:59.999Z"),
    })
  })

  it("rejects an unreadable or inverted date range", () => {
    expectCode({ from: "yesterday" }, "INVALID_DATE_RANGE")
    expectCode({ from: "2026-12-02", to: "2026-12-01" }, "INVALID_DATE_RANGE")
  })

  it("searches the order number, the phone number and the customer name", () => {
    expect(expectQuery({ q: " QQAFP5 " }).filter).toEqual({
      $or: [
        { display_id: { $ilike: "%QQAFP5%" } },
        { phone_number: { $ilike: "%QQAFP5%" } },
        { customer_name: { $ilike: "%QQAFP5%" } },
      ],
    })
  })

  it("only accepts the two known sort directions", () => {
    expect(expectQuery({ sort: "oldest" }).order).toEqual({ created_at: "ASC", id: "ASC" })
    expectCode({ sort: "total" }, "INVALID_SORT")
  })

  it("uses a fixed export batch size and ignores the table page size and offset", () => {
    const query = expectQuery({ limit: "10", offset: "40", order_status: "pending" }, adminOrderExportOptions())
    expect(query.take).toBe(500)
    expect(query.skip).toBe(0)
    expect(query.filter).toEqual({ order_status: ["pending"] })
  })
})

describe("toAdminOrderRow", () => {
  const order = {
    id: "01M8REPRMDFTQNSRTBRQJFXNNQ",
    display_id: "MAXX-261201-QQAFP5",
    customer_id: "cus_01M8E6MKD7Y9QKS39M8H3PYHFS",
    customer_name: "Kyaw Kyaw",
    phone_number: "+959974880709",
    region: "Yangon",
    township: "Hlaing",
    delivery_preference: "bus_gate",
    order_status: "pending",
    payment_status: "unpaid",
    delivery_status: "unfulfilled",
    total_mmk: "434000.00",
    discount_mmk: 0,
    voucher_code: null,
    items_snapshot: [
      { title: "Spark plug", quantity: 2, unit_price_mmk: 200000, line_total_mmk: 400000 },
      { title: "Engine oil", quantity: 1, unit_price_mmk: 34000, line_total_mmk: 34000 },
    ],
    created_at: new Date("2026-12-01T09:24:22.000Z"),
    updated_at: "2026-12-01T09:24:22.000Z",
    reservation_expires_at: null,
    confirmed_at: null,
  }

  it("projects the columns the staff table renders", () => {
    expect(toAdminOrderRow(order)).toEqual({
      id: "01M8REPRMDFTQNSRTBRQJFXNNQ",
      display_id: "MAXX-261201-QQAFP5",
      customer_id: "cus_01M8E6MKD7Y9QKS39M8H3PYHFS",
      customer_name: "Kyaw Kyaw",
      phone_number: "+959974880709",
      region: "Yangon",
      township: "Hlaing",
      delivery_preference: "bus_gate",
      order_status: "pending",
      payment_status: "unpaid",
      delivery_status: "unfulfilled",
      total_mmk: 434000,
      discount_mmk: 0,
      item_count: 3,
      voucher_code: null,
      cancelled_reason: null,
      created_at: "2026-12-01T09:24:22.000Z",
      updated_at: "2026-12-01T09:24:22.000Z",
      reservation_expires_at: null,
      confirmed_at: null,
    })
  })

  it("survives a row without an items snapshot", () => {
    expect(toAdminOrderRow({ id: "maxxord_1", items_snapshot: null }).item_count).toBe(0)
  })
})
