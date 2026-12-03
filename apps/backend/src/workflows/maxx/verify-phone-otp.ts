import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"
import { OtpService, resolveSmsProvider, type OtpProvider, type OtpPurpose } from "../../modules/maxx/otp"
import { issuePhoneCustomerSessionWorkflow } from "./customer-session"

export type VerifyPhoneOtpInput = {
  challenge_id: string
  phone: string
  code: string
  email?: string | null
  name?: string | null
  /** Optional guard: the client can assert which flow the code belongs to. */
  purpose?: OtpPurpose
}

/**
 * A `smspoh-verify` challenge carries no hash - the code lives on the gateway -
 * so verification needs the provider too. A resolution failure is only logged:
 * a hash-based challenge must still be checkable when `OTP_PROVIDER` is
 * misconfigured, and the gateway path reports its own error if it needs one.
 */
function resolveVerificationProvider(container: {
  resolve: (key: string) => unknown
}): OtpProvider | undefined {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as Logger

  try {
    return resolveSmsProvider(logger)
  } catch (error) {
    logger.warn(
      `OTP verification could not resolve the SMS provider: ${
        error instanceof Error ? error.message : "unknown error"
      }`
    )
    return undefined
  }
}

/**
 * Checks the code against the stored hash (or the gateway) and consumes the
 * challenge. The step rolls back to "unverified" if signing the customer in
 * fails afterwards, so a correct code is not burnt by an unrelated error.
 */
const verifyOtpCodeStep = createStep(
  "verify-otp-code",
  async (input: VerifyPhoneOtpInput, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const provider = resolveVerificationProvider(container)
    const verified = await new OtpService({ service, provider }).verifyOtp({
      challenge_id: input.challenge_id,
      phone: input.phone,
      code: input.code,
      purpose: input.purpose,
    })

    return new StepResponse(verified, { id: verified.id, attempts: verified.attempts_before })
  },
  async (rollback, { container }) => {
    if (!rollback) return

    await container.resolve(MAXX_MODULE).updateOtpChallenges({
      id: rollback.id,
      attempts: rollback.attempts,
      verified_at: null,
      is_used: false,
    })
  }
)

export const verifyPhoneOtpWorkflow = createWorkflow(
  "verify-phone-otp",
  (input: VerifyPhoneOtpInput) => {
    const verified = verifyOtpCodeStep(input)
    const session = issuePhoneCustomerSessionWorkflow.runAsStep({
      input: {
        phone_number: verified.phone_number,
        phone_verified_at: verified.verified_at,
        purpose: verified.purpose,
        email: input.email,
        name: input.name,
      },
    })

    return new WorkflowResponse({
      challenge_id: verified.id,
      phone_number: verified.phone_number,
      purpose: verified.purpose,
      verified_at: verified.verified_at,
      customer_id: session.customer_id,
      token: session.token,
    })
  }
)
