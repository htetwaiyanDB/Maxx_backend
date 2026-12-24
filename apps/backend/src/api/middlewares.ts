import { authenticate, configureStoreSearch, defineMiddlewares, validateAndTransformBody } from "@medusajs/framework/http"
import { requireAdminFeaturePermission } from "./middlewares/require-admin-feature-permission"
import { requireSuperAdmin } from "./middlewares/require-super-admin"
import { disableLegacyAdminCreation } from "./middlewares/disable-legacy-admin-creation"
import { assignUserRolesSchema, createAdminUserSchema, createPermissionSchema, createRoleSchema, updateAdminUserSchema, updateRolePermissionsSchema } from "./admin/rbac/validators"

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
//
// Custom routes do not inherit authentication from core, so every route group
// that reads `auth_context` has to ask for it here. Catalog accepts guest
// requests but reads an optional customer identity for customer-group prices.
export default defineMiddlewares({
  routes: [
    {
      method: ["GET"],
      matcher: "/rbac/me/permissions",
      middlewares: [authenticate("user", ["session", "bearer"])],
    },
    {
      matcher: "/admin/rbac/{*splat}",
      middlewares: [authenticate("user", ["session", "bearer"])],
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
      matcher: "/admin/rbac/users",
      middlewares: [requireSuperAdmin, validateAndTransformBody(createAdminUserSchema)],
    },
    {
      method: ["POST"],
      matcher: "/admin/rbac/users/:id",
      middlewares: [requireSuperAdmin, validateAndTransformBody(updateAdminUserSchema)],
    },
    {
      method: ["DELETE"],
      matcher: "/admin/rbac/users/:id",
      middlewares: [requireSuperAdmin],
    },
    {
      method: ["POST"],
      matcher: "/admin/invites",
      middlewares: [disableLegacyAdminCreation],
    },
    {
      method: ["POST"],
      matcher: "/auth/user/:auth_provider/register",
      middlewares: [disableLegacyAdminCreation],
    },
    {
      method: ["POST"],
      matcher: "/auth/:auth_provider/user",
      middlewares: [disableLegacyAdminCreation],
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
      matcher: "/admin/maxx/{*splat}",
      middlewares: [authenticate("user", ["session", "bearer", "api-key"])],
      audit: true,
    },
    {
      matcher: "/admin",
      middlewares: [requireAdminFeaturePermission],
    },
    {
      method: ["POST"],
      matcher: "/store/maxx/checkout",
      middlewares: [authenticate("customer", ["session", "bearer"])],
    },
    {
      method: ["POST"],
      matcher: "/store/maxx/vouchers/validate",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
    },
    {
      method: ["GET"],
      matcher: "/store/maxx/carts/:cartId/tax-breakdown",
      middlewares: [authenticate("customer", ["session", "bearer"], { allowUnauthenticated: true })],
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
      method: ["GET"],
      matcher: "/store/orders/:order_id/viber-handoff",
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
