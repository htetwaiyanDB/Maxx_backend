import { MedusaRequest } from "@medusajs/framework/http"

/**
 * Claims Medusa's `authenticate` middleware attaches to the request. The public
 * `MedusaRequest` type in 2.23 does not declare the property, so it is read
 * through this helper instead of casting at every call site.
 */
export type MaxxAuthContext = {
  actor_id?: string
  actor_type?: string
  auth_identity_id?: string
  user_metadata?: Record<string, unknown> | null
}

export function getAuthContext(req: MedusaRequest): MaxxAuthContext | undefined {
  return (req as unknown as { auth_context?: MaxxAuthContext }).auth_context
}

export function requireCustomerId(req: MedusaRequest): string | null {
  const auth = getAuthContext(req)
  if (auth?.actor_type !== "customer" || !auth.actor_id) return null
  return auth.actor_id
}
