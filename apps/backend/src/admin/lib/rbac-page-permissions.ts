const pagePermissions: Record<string, string> = {
  "/orders": "orders:read",
  "/maxx-orders": "orders:read",
  "/products": "products:read",
  "/collections": "collections:read",
  "/categories": "product-categories:read",
  "/product-options": "product-options:read",
  "/maxx-motorcycle-brands": "motorcycle-brands:read",
  "/maxx-motorcycle-models": "motorcycle-models:read",
  "/maxx-vouchers": "vouchers:read",
  "/maxx-price-tiers": "quantity-price-tiers:read",
  "/maxx-product-attributes": "product-attributes:read",
  "/maxx-after-sales": "after-sales:read",
  "/maxx-transport-gates": "transport-gates:read",
  "/maxx-reports": "reports:read",
  "/inventory": "inventory-items:read",
  "/reservations": "reservations:read",
  "/customers": "customers:read",
  "/maxx-customers": "customers:read",
  "/customer-groups": "customer-groups:read",
  "/promotions": "promotions:read",
  "/campaigns": "campaigns:read",
  "/price-lists": "price-lists:read",
  "/settings/store": "stores:read",
  "/settings/users": "users:read",
  "/settings/team-users": "users:read",
  "/settings/rbac": "rbac:manage",
  "/settings/maxx-site-content": "site-content:read",
  "/settings/regions": "regions:read",
  "/settings/tax-regions": "tax-regions:read",
  "/settings/return-reasons": "return-reasons:read",
  "/settings/refund-reasons": "refund-reasons:read",
  "/settings/sales-channels": "sales-channels:read",
  "/settings/product-types": "product-types:read",
  "/settings/product-tags": "product-tags:read",
  "/settings/locations": "stock-locations:read",
  "/settings/property-labels": "property-labels:read",
  "/settings/translations": "translations:read",
  "/settings/publishable-api-keys": "api-keys:read",
  "/settings/secret-api-keys": "api-keys:read",
  "/settings/workflows": "workflows-executions:read",
  "/settings/search": "search-indexes:read",
  "/settings/announcements": "notifications:read",
}

const publicAccountPages = ["/settings/profile", "/settings/my-account"]
const publicAuthPages = ["/login", "/reset-password", "/invite"]

export function isPublicAuthPage(path: string): boolean {
  return publicAuthPages.some((page) => path === page || path.startsWith(`${page}/`))
}

export function permissionForPage(path: string): string | null {
  if (isPublicAuthPage(path)) return null
  if (publicAccountPages.some((page) => path === page || path.startsWith(`${page}/`))) return null
  const page = Object.keys(pagePermissions).sort((a, b) => b.length - a.length)
    .find((page) => path === page || path.startsWith(`${page}/`))
  return page ? pagePermissions[page] : "rbac:manage"
}

export function canOpenSettings(codes: Set<string>): boolean {
  return Object.entries(pagePermissions).some(([page, code]) => page.startsWith("/settings/") && codes.has(code))
}

export function firstAllowedPage(codes: Set<string>): string {
  return ["/maxx-reports", "/maxx-orders", "/products", ...Object.keys(pagePermissions)].find((page) => codes.has(pagePermissions[page])) ?? "/settings/profile"
}
