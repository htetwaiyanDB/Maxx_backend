// These labels describe where a staff member encounters a feature in Admin.
// They do not change the permission codes or API authorization.
const dashboardResources = new Set([
  "after-sales", "campaigns", "claims", "collections", "compatibilities",
  "customer-groups", "customers", "draft-orders", "exchanges", "fulfillments",
  "inventory-items", "motorcycle-brands", "motorcycle-models", "order-changes",
  "order-edits", "orders", "payment-collections", "payments", "price-lists",
  "maxx-order", "maxx-payment", "maxx-refund", "vouchers", "quantity-price-tiers",
  "product-attributes",
  "transport-gates",
  "product-categories", "product-options", "product-variants", "products",
  "promotions", "reports", "reservations", "returns",
])

const settingsResources = new Set([
  "site-content",
  "api-keys", "audit-logs", "currencies", "fulfillment-providers",
  "fulfillment-sets", "locales", "modules", "notifications", "plugins",
  "price-preferences", "product-tags", "product-types", "property-labels",
  "rbac", "refund-reasons", "regions", "return-reasons", "sales-channels",
  "search", "search-indexes", "shipping-option-types", "shipping-options",
  "shipping-profiles", "stock-locations", "stores", "tax-providers",
  "tax-rates", "tax-regions", "translations", "users", "workflows-executions",
])

export const permissionAreas = [
  { id: "dashboard", title: "Dashboard pages", description: "Orders, products, customers, inventory, and other daily work." },
  { id: "settings", title: "Settings pages", description: "Store setup, staff access, and configuration." },
  { id: "other", title: "Shared and custom", description: "Admin shell features and permissions without a dedicated page." },
] as const

export function permissionAreaForResource(resource: string) {
  if (dashboardResources.has(resource)) return "dashboard"
  if (settingsResources.has(resource)) return "settings"
  return "other"
}
