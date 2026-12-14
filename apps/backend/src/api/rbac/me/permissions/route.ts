import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { dashboardPermissionsForAccess } from "../../../../modules/rbac/dashboard-permissions"
import { effectiveAccessForUser } from "../../../../modules/rbac/effective-access"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const authContext = (req as AuthenticatedMedusaRequest).auth_context
  if (!authContext?.actor_id || authContext.actor_type !== "user") {
    res.status(403).json({ message: "Forbidden: missing required permission" })
    return
  }
  const userId = authContext.actor_id
  const { roles, isSuperAdmin, permissions } = await effectiveAccessForUser(req.scope, userId)
  res.json({
    permissions: dashboardPermissionsForAccess(permissions, isSuperAdmin),
    roles: roles.map((role) => ({ id: role.id, name: role.name })),
    covered_roles: roles.map((role) => role.name),
  })
}
