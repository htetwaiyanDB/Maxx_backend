/**
 * Phone sign-in owns a dedicated auth identity provider handle. No Medusa auth
 * provider is registered under it: the MaxX OTP service verifies the code and
 * then signs the customer token itself, so the handle only labels the identity
 * that owns the verified number.
 */
export const PHONE_AUTH_PROVIDER = "phoneotp"

/**
 * `guest_order` only proves the number for that one order. Minting a customer
 * token there would silently open an account the shopper never asked for, so
 * only account purposes get a session.
 */
const CUSTOMER_SESSION_PURPOSES: readonly string[] = ["login", "account_recovery"]

export function shouldIssueCustomerSession(purpose: string): boolean {
  return CUSTOMER_SESSION_PURPOSES.includes(purpose)
}

export type CustomerAuthClaimsInput = {
  customerId: string
  authIdentityId: string
  phoneNumber: string
  phoneVerifiedAt: string
}

/**
 * Medusa's `authenticate` middleware reads these claims straight from the
 * signed payload, so they must match the shape its own auth routes issue.
 */
export function buildCustomerAuthClaims(input: CustomerAuthClaimsInput): Record<string, unknown> {
  return {
    actor_id: input.customerId,
    actor_type: "customer",
    auth_identity_id: input.authIdentityId,
    auth_provider: PHONE_AUTH_PROVIDER,
    mfa_enabled: false,
    app_metadata: { customer_id: input.customerId },
    user_metadata: {
      phone_number: input.phoneNumber,
      phone_verified_at: input.phoneVerifiedAt,
    },
  }
}
