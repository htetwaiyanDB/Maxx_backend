import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RBAC_MODULE } from "../../../../modules/rbac"
import type RbacModuleService from "../../../../modules/rbac/service"
import { roleIdsForUser } from "../../../../modules/rbac/user-roles"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const userId = (req as AuthenticatedMedusaRequest).auth_context.actor_id
  const roleIds = await roleIdsForUser(req.scope, userId)
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const roles = roleIds.length
    ? (await service.listRoles({ id: roleIds }, { take: roleIds.length })).filter((role) => role.is_active)
    : []
  const isSuperAdmin = roles.some((role) => role.slug === "super-admin")
  const permissions = isSuperAdmin ? [] : await service.permissionCodesForRoles(roles.map((role) => role.id))
  res.json({ user_id: userId, is_super_admin: isSuperAdmin, permissions })
}
