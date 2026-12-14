import type { NextFunction } from "express"
import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"
import { roleIdsForUser } from "../../modules/rbac/user-roles"

export function requirePermission(permissionCode: string) {
  return async (req: MedusaRequest, res: MedusaResponse, next: NextFunction) => {
    const authContext = (req as AuthenticatedMedusaRequest).auth_context
    const userId = authContext?.actor_id
    if (!userId || authContext?.actor_type !== "user") {
      res.status(403).json({ message: "Forbidden: missing required permission" })
      return
    }
    try {
      let roleIds
      try {
        roleIds = await roleIdsForUser(req.scope, userId)
      } catch (error) {
        console.error("RBAC user role link lookup failed", error)
        res.status(503).json({ code: "RBAC_USER_ROLE_LINK_FAILED", message: "Access control lookup failed" })
        return
      }
      const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
      const roles = roleIds.length
        ? (await service.listRoles({ id: roleIds }, { take: roleIds.length })).filter((role) => role.is_active)
        : []
      if (roles.some((role) => role.slug === "super-admin")) return next()
      let codes
      try {
        codes = await service.permissionCodesForRoles(roles.map((role) => role.id))
      } catch (error) {
        console.error("RBAC permission lookup failed", error)
        res.status(503).json({ code: "RBAC_PERMISSION_LOOKUP_FAILED", message: "Access control lookup failed" })
        return
      }
      if (codes.includes(permissionCode)) return next()
      res.status(403).json({ message: "Forbidden: missing required permission" })
    } catch (error) {
      console.error("RBAC setup failed", error)
      res.status(503).json({ code: "RBAC_SETUP_FAILED", message: "Access control lookup failed" })
    }
  }
}
