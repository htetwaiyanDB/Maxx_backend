import { adminFeaturePermissions } from "./admin-permissions"

// Medusa's Admin UI uses singular policy resources and separate CRUD actions.
// Our custom RBAC keeps plural API resources with read/write actions.
const dashboardResources: Record<string, string> = {
  "api-keys": "api_key",
  "audit-logs": "audit_log",
  "campaigns": "campaign",
  "claims": "order_claim",
  "collections": "product_collection",
  "currencies": "currency",
  "customer-groups": "customer_group",
  "customers": "customer",
  "draft-orders": "draft_order",
  "exchanges": "order_exchange",
  "fulfillment-providers": "fulfillment_provider",
  "fulfillment-sets": "fulfillment_set",
  "fulfillments": "fulfillment",
  "inventory-items": "inventory_item",
  "notifications": "notification",
  "order-changes": "order_change",
  "order-edits": "order_edit",
  "orders": "order",
  "payment-collections": "payment_collection",
  "payments": "payment",
  "price-lists": "price_list",
  "price-preferences": "price_preference",
  "product-categories": "product_category",
  "product-options": "product_option",
  "product-tags": "product_tag",
  "product-types": "product_type",
  "product-variants": "product_variant",
  "products": "product",
  "promotions": "promotion",
  "property-labels": "property_label",
  "refund-reasons": "refund_reason",
  "regions": "region",
  "reservations": "reservation_item",
  "return-reasons": "return_reason",
  "returns": "return",
  "sales-channels": "sales_channel",
  "search-indexes": "search_index",
  "shipping-option-types": "shipping_option_type",
  "shipping-options": "shipping_option",
  "shipping-profiles": "shipping_profile",
  "stock-locations": "stock_location",
  "stores": "store",
  "tax-providers": "tax_provider",
  "tax-rates": "tax_rate",
  "tax-regions": "tax_region",
  "translations": "translation",
  // The dashboard guards the product media picker with `file:create`.
  // Upload requests still use the `/admin/uploads` API and `uploads:write`.
  "uploads": "file",
  "users": "user",
  "views": "view",
  "workflows-executions": "workflow_execution",
}

// These dashboard resources are reached through API routes guarded by the
// parent feature permission. Keep their UI permissions tied to that same grant.
const dashboardResourceAliases: Record<string, string[]> = {
  "customers": ["customer_address"],
  "fulfillment-sets": ["service_zone"],
  "inventory-items": ["inventory_level"],
  "layouts": ["layout_configuration"],
  "orders": ["order_address", "order_credit_line", "capture", "refund"],
  "product-options": ["product_option_value"],
  "stores": ["store_locale"],
  "translations": ["translation_setting"],
  "views": ["view_configuration"],
}

const rbacDashboardResources = ["invite", "rbac_policy", "rbac_role", "rbac_role_assignment"]

export function dashboardPermissionsForAccess(codes: string[], isSuperAdmin: boolean): string[] {
  const source = isSuperAdmin
    ? [...adminFeaturePermissions.map(({ code }) => code), "rbac:manage", "reports:read"]
    : codes
  const mapped = new Set(source)
  for (const code of source) {
    const [resource, action] = code.split(":")
    const resources = [dashboardResources[resource], ...(dashboardResourceAliases[resource] ?? [])].filter(Boolean)
    for (const dashboardResource of resources) {
      if (action === "read") mapped.add(`${dashboardResource}:read`)
      if (action === "write") {
        for (const operation of ["create", "update", "delete"]) mapped.add(`${dashboardResource}:${operation}`)
      }
    }
    if (action === "read" && ["product-variants", "price-lists"].includes(resource)) mapped.add("price:read")
    if (action === "write" && resource === "search-indexes") mapped.add("search_index_sync:create")
  }
  if (source.includes("rbac:manage")) {
    mapped.add("user:read")
    for (const resource of rbacDashboardResources) {
      for (const operation of ["read", "create", "update", "delete"]) mapped.add(`${resource}:${operation}`)
    }
  }
  return [...mapped]
}
