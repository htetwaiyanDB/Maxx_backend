import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, CustomerWorkflowEvents, generateJwtToken, Modules } from "@medusajs/framework/utils"
import { emitEventStep } from "@medusajs/medusa/core-flows"
import { buildCustomerAuthClaims, PHONE_AUTH_PROVIDER, shouldIssueCustomerSession } from "../../modules/maxx/session"
import { syncCustomerProfile } from "../../lib/customer-profile"

export type IssuePhoneCustomerSessionInput = {
  phone_number: string
  phone_verified_at: string
  purpose: string
  email?: string | null
  name?: string | null
}

type PhoneCustomer = {
  customer_id: string | null
  auth_identity_id: string | null
  created_customers: { id: string }[]
}

type PhoneCustomerRollback = {
  created_customer_id?: string
  created_auth_identity_id?: string
}

/**
 * A customer may already own an auth identity created by Medusa's emailpass
 * flow. Reusing it keeps one identity per customer; if the JSON metadata filter
 * is unsupported or fails, a second identity is created instead of linking the
 * phone to the wrong account.
 */
async function findCustomerAuthIdentityId(container: MedusaContainer, customerId: string): Promise<string | null> {
  try {
    const identities = await container
      .resolve(Modules.AUTH)
      .listAuthIdentities({ app_metadata: { customer_id: customerId } }, { take: 1 })
    return identities[0]?.id ?? null
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .debug(
        `Auth identity lookup by app_metadata failed for customer ${customerId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      )
    return null
  }
}

/**
 * Resolves the customer that owns the verified number, creating the customer
 * and its auth identity on first sign-in. The provider identity (not the
 * customer record) is the source of truth: the customer module cannot filter by
 * phone, and the identity keeps the number verified once per account.
 */
const resolvePhoneCustomerStep = createStep(
  "resolve-phone-customer",
  async (input: IssuePhoneCustomerSessionInput, { container }) => {
    if (!shouldIssueCustomerSession(input.purpose)) {
      return new StepResponse<PhoneCustomer, PhoneCustomerRollback>({
        customer_id: null,
        auth_identity_id: null,
        created_customers: [],
      })
    }

    const authService = container.resolve(Modules.AUTH)
    const customerService = container.resolve(Modules.CUSTOMER)

    let customerId: string | null = null
    let authIdentityId: string | null = null
    let appMetadata: Record<string, unknown> = {}

    const phoneIdentities = await authService.listProviderIdentities(
      { provider: PHONE_AUTH_PROVIDER, entity_id: input.phone_number },
      { take: 1 }
    )
    const phoneIdentity = phoneIdentities[0]

    if (phoneIdentity?.auth_identity_id) {
      authIdentityId = phoneIdentity.auth_identity_id
      const identity = await authService.retrieveAuthIdentity(authIdentityId)
      appMetadata = identity.app_metadata ?? {}
      const linkedCustomerId = appMetadata.customer_id
      if (typeof linkedCustomerId === "string") {
        const linkedCustomers = await customerService.listCustomers({ id: linkedCustomerId }, { take: 1 })
        customerId = linkedCustomers[0]?.id ?? null
      }
    }

    if (!customerId && input.email) {
      const existingByEmail = await customerService.listCustomers({ email: input.email }, { take: 1 })
      customerId = existingByEmail[0]?.id ?? null
    }

    const rollback: PhoneCustomerRollback = {}
    const createdCustomers: { id: string }[] = []

    if (!customerId) {
      const created = await customerService.createCustomers({
        email: input.email ?? null,
        first_name: input.name ?? null,
        phone: input.phone_number,
        has_account: true,
        metadata: {
          created_via: PHONE_AUTH_PROVIDER,
          phone_verified_at: input.phone_verified_at,
          ...(input.name ? { name: input.name } : {}),
        },
      })
      customerId = created.id
      rollback.created_customer_id = created.id
      createdCustomers.push({ id: created.id })
    } else {
      try {
        await syncCustomerProfile(container, customerId, {
          name: input.name,
          email: input.email,
          phone: input.phone_number,
        })
      } catch (error) {
        container.resolve(ContainerRegistrationKeys.LOGGER).warn(
          `Could not sync customer profile ${customerId}: ${error instanceof Error ? error.message : "unknown error"}`
        )
      }
    }

    if (authIdentityId) {
      if (appMetadata.customer_id !== customerId) {
        await authService.updateAuthIdentities({
          id: authIdentityId,
          app_metadata: { ...appMetadata, customer_id: customerId },
        })
      }
    } else {
      const linkedIdentityId = await findCustomerAuthIdentityId(container, customerId)

      if (linkedIdentityId) {
        authIdentityId = linkedIdentityId
        await authService.createProviderIdentities({
          provider: PHONE_AUTH_PROVIDER,
          entity_id: input.phone_number,
          auth_identity_id: linkedIdentityId,
          user_metadata: { phone_number: input.phone_number },
        })
      } else {
        const identity = await authService.createAuthIdentities({
          app_metadata: { customer_id: customerId },
          provider_identities: [
            {
              provider: PHONE_AUTH_PROVIDER,
              entity_id: input.phone_number,
              user_metadata: { phone_number: input.phone_number },
            },
          ],
        })
        authIdentityId = identity.id
        rollback.created_auth_identity_id = identity.id
      }
    }

    return new StepResponse<PhoneCustomer, PhoneCustomerRollback>(
      { customer_id: customerId, auth_identity_id: authIdentityId, created_customers: createdCustomers },
      rollback
    )
  },
  async (rollback, { container }) => {
    if (rollback?.created_auth_identity_id) {
      await container.resolve(Modules.AUTH).deleteAuthIdentities([rollback.created_auth_identity_id])
    }
    if (rollback?.created_customer_id) {
      await container.resolve(Modules.CUSTOMER).deleteCustomers(rollback.created_customer_id)
    }
  }
)

type IssueCustomerTokenInput = {
  customer_id: string | null
  auth_identity_id: string | null
  phone_number: string
  phone_verified_at: string
}

const issueCustomerTokenStep = createStep(
  "issue-customer-token",
  async (input: IssueCustomerTokenInput, { container }) => {
    if (!input.customer_id || !input.auth_identity_id) {
      return new StepResponse<{ token: string | null }>({ token: null })
    }

    const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
    const { http } = config.projectConfig
    const token = generateJwtToken(
      buildCustomerAuthClaims({
        customerId: input.customer_id,
        authIdentityId: input.auth_identity_id,
        phoneNumber: input.phone_number,
        phoneVerifiedAt: input.phone_verified_at,
      }),
      {
        secret: http.jwtSecret,
        expiresIn: http.jwtExpiresIn,
        jwtOptions: http.jwtOptions,
      }
    )

    return new StepResponse({ token })
  }
)

/**
 * Turns a verified SMS challenge into a customer session. Only `login` and
 * `account_recovery` purposes get a token; `guest_order` leaves the customer
 * untouched and answers with `token: null`.
 */
export const issuePhoneCustomerSessionWorkflow = createWorkflow(
  "issue-phone-customer-session",
  (input: IssuePhoneCustomerSessionInput) => {
    const resolved = resolvePhoneCustomerStep(input)

    emitEventStep({
      eventName: CustomerWorkflowEvents.CREATED,
      data: resolved.created_customers,
    })

    const issued = issueCustomerTokenStep({
      customer_id: resolved.customer_id,
      auth_identity_id: resolved.auth_identity_id,
      phone_number: input.phone_number,
      phone_verified_at: input.phone_verified_at,
    })

    return new WorkflowResponse({
      customer_id: resolved.customer_id,
      auth_identity_id: resolved.auth_identity_id,
      token: issued.token,
    })
  }
)
