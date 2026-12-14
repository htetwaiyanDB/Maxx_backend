import type { NextFunction } from "express"
import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { effectiveAccessForUser } from "../../modules/rbac/effective-access"

export function requirePermission(permissionCode: string) {
  return async (req: MedusaRequest, res: MedusaResponse, next: NextFunction) => {
    const authContext = (req as AuthenticatedMedusaRequest).auth_context
    const userId = authContext?.actor_id
    if (!userId || authContext?.actor_type !== "user") {
      res.status(403).json({ message: "Forbidden: missing required permission" })
      return
    }
    try {
      const { isSuperAdmin, permissions } = await effectiveAccessForUser(req.scope, userId)
      if (isSuperAdmin || permissions.includes(permissionCode)) return next()
      res.status(403).json({ message: "Forbidden: missing required permission" })
    } catch (error) {
      console.error("RBAC access lookup failed", error)
      res.status(503).json({ code: "RBAC_ACCESS_LOOKUP_FAILED", message: "Access control lookup failed" })
    }
  }
}
