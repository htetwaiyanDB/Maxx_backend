import { adminFeaturePermissions, adminPermissionForRequest, coreAdminResources, maxxAdminResources } from "../admin-permissions"

describe("Admin feature permissions", () => {
  it("covers each configured core and MaxX resource for reads and writes", () => {
    const codes = new Set(adminFeaturePermissions.map(({ code }) => code))
    for (const resource of [...coreAdminResources, ...maxxAdminResources]) {
      expect(codes.has(`${resource}:read`)).toBe(true)
      expect(codes.has(`${resource}:write`)).toBe(true)
    }
    expect(codes.size).toBe(adminFeaturePermissions.length)
  })

  it("selects the permission from the full route and HTTP method", () => {
    expect(adminPermissionForRequest("/admin/orders/order_123", "GET")).toBe("orders:read")
    expect(adminPermissionForRequest("/admin/orders/order_123", "POST")).toBe("orders:write")
    expect(adminPermissionForRequest("/admin/maxx/motorcycle-models/123", "DELETE")).toBe("motorcycle-models:write")
    expect(adminPermissionForRequest("/admin/regions", "GET")).toBe("regions:read")
    expect(adminPermissionForRequest("/admin/rbac/roles", "GET")).toBe("rbac:manage")
    expect(adminPermissionForRequest("/admin/invites", "POST")).toBe("rbac:manage")
    expect(adminPermissionForRequest("/admin/new-plugin-feature", "GET")).toBe("rbac:manage")
  })

  it("preserves Medusa invitation, feature flag, and profile bootstrap routes", () => {
    expect(adminPermissionForRequest("/admin/invites/accept", "POST")).toBeNull()
    expect(adminPermissionForRequest("/admin/feature-flags", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/users/me", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/users/me", "POST")).toBeNull()
    expect(adminPermissionForRequest("/store/products", "GET")).toBeNull()
  })
})
