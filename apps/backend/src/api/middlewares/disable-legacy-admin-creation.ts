import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

// Keep login and password reset available while preventing public admin
// registration and new invites. New accounts use the super-admin RBAC route.
export function disableLegacyAdminCreation(_req: MedusaRequest, res: MedusaResponse) {
  res.status(403).json({ message: "Admin registration by invite is disabled. Create users in Settings > Access Control." })
}
