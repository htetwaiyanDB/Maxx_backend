import type { NextFunction } from "express"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { adminPermissionForRequest } from "../../modules/rbac/admin-permissions"
import { requirePermission } from "./require-permission"

export function requireAdminFeaturePermission(req: MedusaRequest, res: MedusaResponse, next: NextFunction) {
  // The Medusa API router is mounted below /admin. Express gives middleware
  // the path relative to that mount, so req.path alone omits /admin.
  const code = adminPermissionForRequest(`${req.baseUrl}${req.path}`, req.method)
  if (!code) return next()
  return requirePermission(code)(req, res, next)
}
