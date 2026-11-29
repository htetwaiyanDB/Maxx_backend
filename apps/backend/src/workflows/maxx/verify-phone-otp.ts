import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"
import { OtpService, type OtpPurpose } from "../../modules/maxx/otp"
import { issuePhoneCustomerSessionWorkflow } from "./customer-session"

export type VerifyPhoneOtpInput = {
  challenge_id: string
  phone: string
  code: string
  email?: string | null
  /** Optional guard: the client can assert which flow the code belongs to. */
  purpose?: OtpPurpose
}

/**
 * Checks the code against the stored hash and consumes the challenge. The step
 * rolls back to "unverified" if signing the customer in fails afterwards, so a
 * correct code is not burnt by an unrelated error.
 */
const verifyOtpCodeStep = createStep(
  "verify-otp-code",
  async (input: VerifyPhoneOtpInput, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const verified = await new OtpService({ service }).verifyOtp({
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
