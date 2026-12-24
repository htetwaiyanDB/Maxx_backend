/// <reference types="jest" />

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { GET } from "../route"

function request(orderId: string, customerId?: string) {
  const listMaxxOrders = jest.fn().mockResolvedValue([])
  const req = {
    params: { order_id: orderId },
    auth_context: customerId ? { actor_type: "customer", actor_id: customerId } : undefined,
    scope: { resolve: () => ({ listMaxxOrders }) },
  } as unknown as MedusaRequest
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  } as unknown as MedusaResponse
  return { req, res, listMaxxOrders }
}

describe("GET /store/orders/:order_id/viber-handoff", () => {
  it("requires a customer before looking up an order", async () => {
    const { req, res, listMaxxOrders } = request("MAXX-123")

    await GET(req, res)

    expect(res.status).toHaveBeenCalledWith(401)
    expect(listMaxxOrders).not.toHaveBeenCalled()
  })

  it("scopes display ID lookups to the authenticated customer", async () => {
    const { req, res, listMaxxOrders } = request("maxx-123", "cus_owner")

    await GET(req, res)

    expect(listMaxxOrders).toHaveBeenNthCalledWith(1, { id: "maxx-123", customer_id: "cus_owner" }, { take: 1 })
    expect(listMaxxOrders).toHaveBeenNthCalledWith(2, { display_id: "MAXX-123", customer_id: "cus_owner" }, { take: 1 })
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ code: "ORDER_NOT_FOUND" })
  })
})
