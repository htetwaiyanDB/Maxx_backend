import { authenticate, configureStoreSearch, defineMiddlewares, validateAndTransformBody } from "@medusajs/framework/http"
import { requirePermission } from "./middlewares/require-permission"
import { assignUserRolesSchema, createPermissionSchema, createRoleSchema, updateRolePermissionsSchema } from "./admin/rbac/validators"

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
//
// Custom routes do not inherit authentication from core, so every route group
// that reads `auth_context` has to ask for it here. Catalog accepts guest
// requests but reads an optional customer identity for customer-group prices.
export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin/rbac/{*splat}",
      middlewares: [authenticate("user", ["session", "bearer"]), requirePermission("rbac:manage")],
      audit: true,
    },
    {
      method: ["POST"],
      matcher: "/admin/rbac/roles",
      middlewares: [validateAndTransformBody(createRoleSchema)],
    },
    {
      method: ["POST"],
      matcher: "/admin/rbac/users/:id/roles",
      middlewares: [validateAndTransformBody(assignUserRolesSchema)],
    },
    {
      method: ["POST"],
      matcher: "/admin/rbac/permissions",
      middlewares: [validateAndTransformBody(createPermissionSchema)],
    },
    {
      method: ["POST"],
      matcher: "/admin/rbac/roles/:id/permissions",
      middlewares: [validateAndTransformBody(updateRolePermissionsSchema)],
    },
    {
      method: ["GET"],
      matcher: /^\/admin\/orders(?:\/|$)/,
      middlewares: [requirePermission("orders:read")],
    },
    {
      method: ["POST", "PUT", "PATCH", "DELETE"],
      matcher: /^\/admin\/orders(?:\/|$)/,
      middlewares: [requirePermission("orders:write")],
    },
    {
      method: ["GET"],
      matcher: /^\/admin\/products(?:\/|$)/,
      middlewares: [requirePermission("products:read")],
    },
    {
      method: ["POST", "PUT", "PATCH", "DELETE"],
      matcher: /^\/admin\/products(?:\/|$)/,
      middlewares: [requirePermission("products:write")],
    },
    {
      matcher: /^\/admin\/users(?!\/me(?:\/|$))(?:\/|$)/,
      middlewares: [requirePermission("rbac:manage")],
    },
    {
      matcher: /^\/admin\/invites(?:\/|$)/,
      middlewares: [requirePermission("rbac:manage")],
    },
    {
      method: ["GET"],
      matcher: /^\/admin\/maxx\/(?:orders|after-sales)(?:\/|$)/,
      middlewares: [requirePermission("orders:read")],
    },
    {
      method: ["POST", "PUT", "PATCH", "DELETE"],
      matcher: /^\/admin\/maxx\/(?:orders|after-sales)(?:\/|$)/,
      middlewares: [requirePermission("orders:write")],
    },
    {
      matcher: /^\/admin\/maxx\/reports(?:\/|$)/,
      middlewares: [requirePermission("reports:read")],
    },
    {
      method: ["GET"],
      matcher: /^\/admin\/maxx\/(?:motorcycle-brands|motorcycle-models|compatibilities|products)(?:\/|$)/,
      middlewares: [requirePermission("products:read")],
    },
    {
      method: ["POST", "PUT", "PATCH", "DELETE"],
      matcher: /^\/admin\/maxx\/(?:motorcycle-brands|motorcycle-models|compatibilities|products)(?:\/|$)/,
      middlewares: [requirePermission("products:write")],
    },
    {
      matcher: "/admin/maxx/{*splat}",
      middlewares: [authenticate("user", ["session", "bearer", "api-key"])],
      audit: true,
    },
    {
      method: ["POST"],
      matcher: "/store/maxx/checkout",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ["GET"],
      matcher: "/store/maxx/catalog",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
    // My Orders: the list and the detail both resolve the customer id from the
    // verified session, so they must sit behind `authenticate`. Order tracking is
    // public by design (order number + phone number) and is not listed here.
    {
      method: ["GET"],
      matcher: "/store/maxx/orders",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ["GET"],
      matcher: "/store/maxx/orders/:id",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ["POST"],
      matcher: "/store/orders/:order_id/cancel",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ["POST"],
      matcher: "/store/orders/:order_id/after-sales",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ['POST'],
      matcher: '/store/search',
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
  ],
})
