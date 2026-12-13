/// <reference types="jest" />

import { requireStaff } from "../../api/admin/maxx/helpers"

describe("MaxX admin access", () => {
  const originalAllowlist = process.env.MAXX_ADMIN_USER_IDS

  afterAll(() => {
    if (originalAllowlist === undefined) delete process.env.MAXX_ADMIN_USER_IDS
    else process.env.MAXX_ADMIN_USER_IDS = originalAllowlist
  })

  it("accepts any authenticated Medusa admin without an environment allowlist", () => {
    delete process.env.MAXX_ADMIN_USER_IDS
    const req = { auth_context: { actor_type: "user", actor_id: "user_invited" } }
    const res = { status: jest.fn(), json: jest.fn() }

    expect(requireStaff(req as never, res as never)).toBe("user_invited")
    expect(res.status).not.toHaveBeenCalled()
  })

  it.each([
    { actor_type: "customer", actor_id: "cus_1" },
    { actor_type: "user" },
    undefined,
  ])("rejects a request without an authenticated admin identity: %p", (auth_context) => {
    const req = { auth_context }
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }

    expect(requireStaff(req as never, res as never)).toBeNull()
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({ code: "STAFF_AUTH_REQUIRED" })
  })
})
