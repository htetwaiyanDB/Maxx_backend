import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"
import { OtpService, resolveSmsProvider, type OtpPurpose } from "../../modules/maxx/otp"

export type SendPhoneOtpInput = {
  phone: string
  purpose: OtpPurpose
  ip_address?: string | null
  device_id?: string | null
}

/**
 * Generates the code, stores its hash and hands the plain code to the
 * configured SMS provider. With `OTP_PROVIDER=mock` the provider only logs it,
 * so the whole flow can be exercised without sending a real SMS.
 */
const sendOtpCodeStep = createStep(
  "send-otp-code",
  async (input: SendPhoneOtpInput, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    const provider = resolveSmsProvider(logger)

    const challenge = await new OtpService({ service, provider, logger }).sendOtp({
      phone: input.phone,
      purpose: input.purpose,
      ip_address: input.ip_address,
      device_id: input.device_id,
    })

    return new StepResponse(challenge, challenge.id)
  },
  async (challengeId, { container }) => {
    if (challengeId) await container.resolve(MAXX_MODULE).deleteOtpChallenges(challengeId)
  }
)

export const sendPhoneOtpWorkflow = createWorkflow(
  "send-phone-otp",
  (input: SendPhoneOtpInput) => {
    const challenge = sendOtpCodeStep(input)

    return new WorkflowResponse({
      challenge: {
        id: challenge.id,
        phone_number: challenge.phone_number,
        purpose: challenge.purpose,
        attempts: challenge.attempts,
        max_attempts: challenge.max_attempts,
        expires_at: challenge.expires_at,
        resend_after_seconds: challenge.resend_after_seconds,
      },
      provider: challenge.provider,
    })
  }
)
