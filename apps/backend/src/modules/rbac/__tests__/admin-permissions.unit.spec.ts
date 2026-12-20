import { adminFeaturePermissions, adminPermissionForRequest, coreAdminResources, maxxAdminResources } from "../admin-permissions"
import { dashboardPermissionsForAccess } from "../dashboard-permissions"
import { canOpenSettings, isPublicAuthPage, permissionForPage } from "../../../admin/lib/rbac-page-permissions"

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
    expect(adminPermissionForRequest("/admin/maxx/orders/order_123/verify-payment", "POST")).toBe("maxx-payment:verify")
    expect(adminPermissionForRequest("/admin/maxx/orders/order_123/dispatch", "POST")).toBe("maxx-order:dispatch")
    expect(adminPermissionForRequest("/admin/maxx/orders/order_123/resolve-refund", "POST")).toBe("maxx-refund:resolve")
    expect(adminPermissionForRequest("/admin/maxx/orders/order_123/confirm-details", "POST")).toBe("maxx-order:edit")
    expect(adminPermissionForRequest("/admin/maxx/after-sales/case_123/resolve", "POST")).toBe("maxx-refund:resolve")
    expect(adminPermissionForRequest("/admin/regions", "GET")).toBe("regions:read")
    expect(adminPermissionForRequest("/admin/rbac/roles", "GET")).toBe("rbac:manage")
    expect(adminPermissionForRequest("/admin/rbac/users", "GET")).toBe("users:read")
    expect(adminPermissionForRequest("/admin/rbac/users/user_123/roles", "GET")).toBe("users:read")
    expect(adminPermissionForRequest("/admin/rbac/users/user_123/roles", "POST")).toBe("rbac:manage")
    expect(adminPermissionForRequest("/admin/invites", "POST")).toBe("rbac:manage")
    expect(adminPermissionForRequest("/admin/new-plugin-feature", "GET")).toBe("rbac:manage")
  })

  it("preserves Medusa invitation, feature flag, and profile bootstrap routes", () => {
    expect(adminPermissionForRequest("/admin/invites/accept", "POST")).toBeNull()
    expect(adminPermissionForRequest("/admin/feature-flags", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/users/me", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/users/me", "POST")).toBeNull()
    expect(adminPermissionForRequest("/admin/rbac/me", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/modules", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/layouts/sidebar/configuration", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/layouts/product.list/configuration", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/views/product/columns", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/views/product/configurations/active", "GET")).toBeNull()
    expect(adminPermissionForRequest("/admin/layouts/sidebar/configuration", "POST")).toBe("layouts:write")
    expect(adminPermissionForRequest("/admin/views/product/configurations", "POST")).toBe("views:write")
    expect(adminPermissionForRequest("/store/products", "GET")).toBeNull()
  })

  it("leaves authentication pages outside the navigation permission guard", () => {
    for (const path of ["/login", "/reset-password", "/invite", "/invite/accept"]) {
      expect(isPublicAuthPage(path)).toBe(true)
      expect(permissionForPage(path)).toBeNull()
    }
    expect(isPublicAuthPage("/products")).toBe(false)
  })

  it("maps each default role to the dashboard's read and action permissions", () => {
    const presets = {
      admin: ["orders:read", "orders:write", "products:read", "products:write", "reports:read"],
      manager: ["orders:read", "orders:write", "products:read", "products:write"],
      staff: ["orders:read", "products:read"],
    }
    for (const [role, codes] of Object.entries(presets)) {
      const native = new Set(dashboardPermissionsForAccess(codes, false))
      expect(native.has("order:read")).toBe(true)
      expect(native.has("product:read")).toBe(true)
      expect(native.has("inventory_item:read")).toBe(false)
      expect(native.has("customer:read")).toBe(false)
      expect(native.has("order:create")).toBe(role !== "staff")
      expect(native.has("product:update")).toBe(role !== "staff")
      expect(native.has("order:delete")).toBe(role !== "staff")
      expect(native.has("reports:read")).toBe(role === "admin")
      const custom = new Set(codes)
      expect(permissionForPage("/orders")).toBe("orders:read")
      expect(permissionForPage("/products")).toBe("products:read")
      expect(permissionForPage("/inventory")).toBe("inventory-items:read")
      expect(canOpenSettings(custom)).toBe(false)
    }
  })

  it("combines custom roles without granting unrelated pages or write actions", () => {
    const codes = ["inventory-items:read", "customers:read", "users:read"]
    const native = new Set(dashboardPermissionsForAccess(codes, false))
    expect(native.has("inventory_item:read")).toBe(true)
    expect(native.has("customer:read")).toBe(true)
    expect(native.has("user:read")).toBe(true)
    expect(native.has("inventory_item:create")).toBe(false)
    expect(native.has("order:read")).toBe(false)
    expect(permissionForPage("/settings/users")).toBe("users:read")
    expect(permissionForPage("/settings/rbac")).toBe("rbac:manage")
  })

  it("gives the custom super admin access to every mapped dashboard feature", () => {
    const native = new Set(dashboardPermissionsForAccess([], true))
    expect(native.has("order:read")).toBe(true)
    expect(native.has("order:create")).toBe(true)
    expect(native.has("product:delete")).toBe(true)
    expect(native.has("inventory_item:read")).toBe(true)
    expect(native.has("file:create")).toBe(true)
    expect(native.has("rbac:manage")).toBe(true)
  })

  it("shows the media upload control only to roles allowed to upload files", () => {
    const allowed = new Set(dashboardPermissionsForAccess(["uploads:write"], false))
    const readOnly = new Set(dashboardPermissionsForAccess(["uploads:read"], false))

    expect(allowed.has("file:create")).toBe(true)
    expect(readOnly.has("file:create")).toBe(false)
    expect(adminPermissionForRequest("/admin/uploads", "POST")).toBe("uploads:write")
  })

  it.each([
    ["claims", "order_claim"],
    ["exchanges", "order_exchange"],
    ["customers", "customer_address"],
    ["fulfillment-sets", "service_zone"],
    ["inventory-items", "inventory_level"],
    ["layouts", "layout_configuration"],
    ["orders", "order_address"],
    ["orders", "order_credit_line"],
    ["orders", "capture"],
    ["orders", "refund"],
    ["product-options", "product_option_value"],
    ["stores", "store_locale"],
    ["translations", "translation_setting"],
    ["views", "view_configuration"],
  ])("maps %s to the dashboard's %s permission", (apiResource, dashboardResource) => {
    const readOnly = new Set(dashboardPermissionsForAccess([`${apiResource}:read`], false))
    const writer = new Set(dashboardPermissionsForAccess([`${apiResource}:write`], false))

    expect(readOnly.has(`${dashboardResource}:read`)).toBe(true)
    expect(readOnly.has(`${dashboardResource}:create`)).toBe(false)
    expect(writer.has(`${dashboardResource}:create`)).toBe(true)
    expect(writer.has(`${dashboardResource}:update`)).toBe(true)
  })

  it("maps additional dashboard actions to the API permission that authorizes them", () => {
    const variantReader = new Set(dashboardPermissionsForAccess(["product-variants:read"], false))
    const priceListReader = new Set(dashboardPermissionsForAccess(["price-lists:read"], false))
    const reindexer = new Set(dashboardPermissionsForAccess(["search-indexes:write"], false))
    const roleManager = new Set(dashboardPermissionsForAccess(["rbac:manage"], false))

    expect(variantReader.has("price:read")).toBe(true)
    expect(priceListReader.has("price:read")).toBe(true)
    expect(reindexer.has("search_index_sync:create")).toBe(true)
    for (const resource of ["invite", "rbac_policy", "rbac_role", "rbac_role_assignment"]) {
      expect(roleManager.has(`${resource}:read`)).toBe(true)
      expect(roleManager.has(`${resource}:create`)).toBe(true)
    }
    expect(new Set(dashboardPermissionsForAccess(["users:write"], false)).has("invite:create")).toBe(false)
  })

  it("does not turn read access into write access across any feature", () => {
    for (const resource of new Set([...coreAdminResources, ...maxxAdminResources])) {
      const native = new Set(dashboardPermissionsForAccess([`${resource}:read`], false))
      expect(native.has(`${resource}:read`)).toBe(true)
      expect(native.has(`${resource}:write`)).toBe(false)
      const mapped = [...native].filter((code) => !code.startsWith(`${resource}:`))
      expect(mapped.every((code) => code.endsWith(":read"))).toBe(true)
    }
  })
})
