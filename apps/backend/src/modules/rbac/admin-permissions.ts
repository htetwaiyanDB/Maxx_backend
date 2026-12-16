// One resource for each Medusa Admin API feature. Keep this list in sync with
// the top-level routes shipped by the installed Medusa version.
export const coreAdminResources = [
  "api-keys", "audit-logs", "campaigns", "claims", "collections",
  "currencies", "customer-groups", "customers", "draft-orders", "exchanges",
  "fulfillment-providers", "fulfillment-sets", "fulfillments", "inventory-items",
  "layouts", "locales", "modules", "notifications", "order-changes",
  "order-edits", "orders", "payment-collections", "payments", "plugins",
  "price-lists", "price-preferences", "product-categories", "product-options",
  "product-tags", "product-types", "product-variants", "products", "promotions",
  "property-labels", "refund-reasons", "regions", "reservations",
  "return-reasons", "returns", "sales-channels", "search", "search-indexes",
  "shipping-option-types", "shipping-options", "shipping-profiles",
  "stock-locations", "stores", "tax-providers", "tax-rates", "tax-regions",
  "translations", "uploads", "users", "views", "workflows-executions",
] as const

export const maxxAdminResources = [
  "after-sales", "compatibilities", "motorcycle-brands", "motorcycle-models",
  "orders", "products", "reports", "vouchers", "quantity-price-tiers",
  "product-attributes",
  "site-content",
  "transport-gates",
] as const

export const maxxOrderActionPermissions = [
  { code: "maxx-payment:verify", resource: "maxx-payment", action: "verify" },
  { code: "maxx-order:edit", resource: "maxx-order", action: "edit" },
  { code: "maxx-order:dispatch", resource: "maxx-order", action: "dispatch" },
  { code: "maxx-refund:resolve", resource: "maxx-refund", action: "resolve" },
] as const

const coreResourceSet = new Set<string>(coreAdminResources)
const maxxResourceSet = new Set<string>(maxxAdminResources)

// These endpoints are needed before a user can accept an invitation or load
// their own profile. Feature flags are public in Medusa itself.
export function adminPermissionForRequest(path: string, method: string): string | null {
  const segments = path.split("/").filter(Boolean)
  if (segments[0] !== "admin") return null
  if (method === "OPTIONS") return null
  if (segments[1] === "feature-flags" && method === "GET") return null
  // The stock Admin shell needs these read-only configuration requests before
  // it can render any page, including Orders and Products.
  if (method === "GET" && segments.length === 2 && ["stores", "modules", "configuration", "views", "locales", "plugins"].includes(segments[1])) return null
  // Dashboard tables and the sidebar load per-user layout and view metadata
  // from nested routes. These GETs contain UI configuration, not feature data.
  if (method === "GET" && ["layouts", "views"].includes(segments[1])) return null
  if (segments[1] === "invites" && segments[2] === "accept" && method === "POST") return null
  if (segments[1] === "users" && segments[2] === "me") return null
  if (segments[1] === "rbac" && segments[2] === "me" && method === "GET") return null
  if (segments[1] === "rbac" && segments[2] === "users" && method === "GET") return "users:read"
  if (segments[1] === "rbac") return "rbac:manage"
  if (segments[1] === "invites") return "rbac:manage"
  if (segments[1] === "maxx") {
    const resource = segments[2]
    if (!resource || !maxxResourceSet.has(resource)) return "rbac:manage"
    if (resource === "orders" && method !== "GET" && method !== "HEAD") {
      const action = segments[4]
      if (action === "verify-payment") return "maxx-payment:verify"
      if (action === "dispatch" || action === "fulfillment-stage" || action === "delivery-status") return "maxx-order:dispatch"
      if (action === "resolve-refund") return "maxx-refund:resolve"
      return "maxx-order:edit"
    }
    if (resource === "after-sales" && segments[4] === "resolve" && method !== "GET") return "maxx-refund:resolve"
    return `${resource}:${method === "GET" || method === "HEAD" ? "read" : "write"}`
  }
  const resource = segments[1]
  if (!resource || !coreResourceSet.has(resource)) return "rbac:manage"
  return `${resource}:${method === "GET" || method === "HEAD" ? "read" : "write"}`
}

export const adminFeaturePermissions = [
  ...[...new Set([...coreAdminResources, ...maxxAdminResources])].flatMap((resource) => [
  { code: `${resource}:read`, resource, action: "read" },
  { code: `${resource}:write`, resource, action: "write" },
  ]),
  ...maxxOrderActionPermissions,
]
