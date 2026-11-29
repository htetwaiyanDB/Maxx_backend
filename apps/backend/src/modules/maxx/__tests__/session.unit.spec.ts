/// <reference types="jest" />

import { buildCustomerAuthClaims, PHONE_AUTH_PROVIDER, shouldIssueCustomerSession } from "../session"

describe("shouldIssueCustomerSession", () => {
  it("issues a customer session for account purposes", () => {
    expect(shouldIssueCustomerSession("login")).toBe(true)
    expect(shouldIssueCustomerSession("account_recovery")).toBe(true)
  })

  it("never issues a session for guest order verification", () => {
    expect(shouldIssueCustomerSession("guest_order")).toBe(false)
  })

  it("rejects unknown purposes", () => {
    expect(shouldIssueCustomerSession("")).toBe(false)
    expect(shouldIssueCustomerSession("LOGIN")).toBe(false)
  })
})

describe("buildCustomerAuthClaims", () => {
  const claims = buildCustomerAuthClaims({
    customerId: "cus_123",
    authIdentityId: "authid_123",
    phoneNumber: "+959123456789",
    phoneVerifiedAt: "2026-11-27T10:00:00.000Z",
  })

  it("uses the claims Medusa's authenticate middleware reads", () => {
    expect(claims).toMatchObject({
      actor_id: "cus_123",
      actor_type: "customer",
      auth_identity_id: "authid_123",
      auth_provider: PHONE_AUTH_PROVIDER,
      mfa_enabled: false,
      app_metadata: { customer_id: "cus_123" },
    })
  })

  it("keeps the verified phone in user metadata", () => {
    expect(claims.user_metadata).toEqual({
      phone_number: "+959123456789",
      phone_verified_at: "2026-11-27T10:00:00.000Z",
    })
  })

  it("does not leak a password or code into the token", () => {
    const serialized = JSON.stringify(claims)
    expect(serialized).not.toMatch(/code|password/i)
  })
})
