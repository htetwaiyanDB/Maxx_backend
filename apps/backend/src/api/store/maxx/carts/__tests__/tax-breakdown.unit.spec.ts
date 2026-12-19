import { GET } from "../[cartId]/tax-breakdown/route"

const cartId = "cart_test"
const channelId = "sc_test"

function requestFor(cart: Record<string, unknown>, options: {
  customerId?: string
  channels?: string[]
} = {}) {
  const graph = jest.fn(async () => ({ data: [cart] }))
  const req = {
    params: { cartId },
    publishable_key_context: { sales_channel_ids: options.channels ?? [channelId] },
    auth_context: options.customerId
      ? { actor_type: "customer", actor_id: options.customerId } : undefined,
    scope: { resolve: () => ({ graph }) },
  }
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() }
  return { req, res, graph }
}

function calculatedCart(overrides: Record<string, unknown> = {}) {
  return {
    id: cartId,
    customer_id: null,
    sales_channel_id: channelId,
    completed_at: null,
    subtotal: 218095,
    tax_total: 10905,
    total: 229000,
    items: [{ tax_lines: [{ rate: 5 }] }],
    shipping_methods: [],
    ...overrides,
  }
}

describe("GET /store/maxx/carts/:cartId/tax-breakdown", () => {
  it("returns the calculated cart totals and the single configured tax-line rate", async () => {
    const { req, res, graph } = requestFor(calculatedCart())
    await GET(req as never, res as never)

    expect(res.json).toHaveBeenCalledWith({
      cart_id: cartId,
      subtotal_mmk: 218095,
      tax_total_mmk: 10905,
      total_mmk: 229000,
      rate_percent: 5,
    })
    expect(graph).toHaveBeenCalledWith(expect.objectContaining({
      entity: "cart",
      filters: { id: cartId },
      fields: expect.arrayContaining(["subtotal", "tax_total", "total", "items.tax_lines.rate",
        "shipping_methods.tax_lines.rate"]),
    }))
  })

  it("returns null when item and shipping tax lines have different rates", async () => {
    const { req, res } = requestFor(calculatedCart({
      items: [{ tax_lines: [{ rate: 5 }] }],
      shipping_methods: [{ tax_lines: [{ rate: 10 }] }],
    }))
    await GET(req as never, res as never)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ rate_percent: null }))
  })

  it("reads the rate from tax lines even when the effective tax ratio differs", async () => {
    const { req, res } = requestFor(calculatedCart({ subtotal: 1000, tax_total: 25, total: 1025,
      items: [{ tax_lines: [{ rate: 5 }] }] }))
    await GET(req as never, res as never)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ rate_percent: 5 }))
  })

  it("returns null when the cart has no calculated tax", async () => {
    const { req, res } = requestFor(calculatedCart({ tax_total: 0, total: 218095, items: [],
      shipping_methods: [] }))
    await GET(req as never, res as never)
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      tax_total_mmk: 0, total_mmk: 218095, rate_percent: null,
    }))
  })

  it("reads fresh calculated totals after a cart quantity changes", async () => {
    const first = calculatedCart()
    const updated = calculatedCart({ subtotal: 436190, tax_total: 21810, total: 458000,
      items: [{ quantity: 2, tax_lines: [{ rate: 5 }] }] })
    const { req, res, graph } = requestFor(first)
    graph.mockResolvedValueOnce({ data: [first] }).mockResolvedValueOnce({ data: [updated] })

    await GET(req as never, res as never)
    await GET(req as never, res as never)

    expect(graph).toHaveBeenCalledTimes(2)
    expect(res.json).toHaveBeenLastCalledWith({
      cart_id: cartId, subtotal_mmk: 436190, tax_total_mmk: 21810, total_mmk: 458000,
      rate_percent: 5,
    })
  })

  it("keeps guest carts accessible and hides another customer's cart", async () => {
    const guest = requestFor(calculatedCart())
    await GET(guest.req as never, guest.res as never)
    expect(guest.res.status).not.toHaveBeenCalled()

    const owned = requestFor(calculatedCart({ customer_id: "cus_owner" }), { customerId: "cus_other" })
    await GET(owned.req as never, owned.res as never)
    expect(owned.res.status).toHaveBeenCalledWith(404)
    expect(owned.res.json).toHaveBeenCalledWith({ code: "CART_NOT_FOUND" })

    const customer = requestFor(calculatedCart({ customer_id: "cus_owner" }), { customerId: "cus_owner" })
    await GET(customer.req as never, customer.res as never)
    expect(customer.res.status).not.toHaveBeenCalled()
  })

  it("hides carts outside the publishable key's sales channels", async () => {
    const { req, res } = requestFor(calculatedCart(), { channels: ["sc_other"] })
    await GET(req as never, res as never)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ code: "CART_NOT_FOUND" })
  })

  it("does not expose a completed cart", async () => {
    const { req, res } = requestFor(calculatedCart({ completed_at: "2026-12-19T00:00:00Z" }))
    await GET(req as never, res as never)
    expect(res.status).toHaveBeenCalledWith(404)
  })
})
