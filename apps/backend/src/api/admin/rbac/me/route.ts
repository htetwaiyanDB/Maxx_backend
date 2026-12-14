import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { effectiveAccessForUser } from "../../../../modules/rbac/effective-access"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const userId = (req as AuthenticatedMedusaRequest).auth_context.actor_id
  const { isSuperAdmin, permissions } = await effectiveAccessForUser(req.scope, userId)
  res.json({ user_id: userId, is_super_admin: isSuperAdmin, permissions })
}
