import type { NextFunction } from "express"
import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"
import { roleIdsForUser } from "../../modules/rbac/user-roles"

export async function requireSuperAdmin(req: MedusaRequest, res: MedusaResponse, next: NextFunction) {
  const auth = (req as AuthenticatedMedusaRequest).auth_context
  if (auth?.actor_type !== "user" || !auth.actor_id) {
    res.status(403).json({ message: "Forbidden: super-admin role required" })
    return
  }
  try {
    const ids = await roleIdsForUser(req.scope, auth.actor_id)
    const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
    const roles = ids.length ? await service.listRoles({ id: ids }, { take: ids.length }) : []
    if (roles.some((role) => role.slug === "super-admin" && role.is_active)) return next()
    res.status(403).json({ message: "Forbidden: super-admin role required" })
  } catch (error) {
    console.error("RBAC super-admin lookup failed", error)
    res.status(503).json({ code: "RBAC_SUPER_ADMIN_LOOKUP_FAILED", message: "Access control lookup failed" })
  }
}
