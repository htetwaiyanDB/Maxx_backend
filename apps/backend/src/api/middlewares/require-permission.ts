import type { NextFunction } from "express"
import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"

export function requirePermission(permissionCode: string) {
  return async (req: MedusaRequest, res: MedusaResponse, next: NextFunction) => {
    const authContext = (req as AuthenticatedMedusaRequest).auth_context
    const userId = authContext?.actor_id
    if (!userId || authContext?.actor_type !== "user") {
      res.status(403).json({ message: "Forbidden: missing required permission" })
      return
    }
    try {
      const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
      const { data } = await query.graph({
        entity: "user",
        fields: ["id", "custom_rbac_roles.id", "custom_rbac_roles.slug", "custom_rbac_roles.is_active"],
        filters: { id: userId },
      })
      const roles = ((data[0] as { custom_rbac_roles?: { id: string; slug: string; is_active: boolean }[] } | undefined)?.custom_rbac_roles ?? [])
        .filter((role) => role.is_active)
      if (roles.some((role) => role.slug === "super-admin")) return next()
      const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
      const codes = await service.permissionCodesForRoles(roles.map((role) => role.id))
      if (codes.includes(permissionCode)) return next()
      res.status(403).json({ message: "Forbidden: missing required permission" })
    } catch (error) {
      next(error)
    }
  }
}
