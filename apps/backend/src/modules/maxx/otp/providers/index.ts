import type { Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { MockSmsProvider } from "./mock-sms-provider"
import { TwilioSmsProvider } from "./twilio-sms-provider"
import {
  SMS_PROVIDER_NAMES,
  type SmsProvider,
  type SmsProviderName,
} from "./types"

/**
 * `OTP_PROVIDER` selects the delivery channel:
 * - `mock` (default): no external call, the code is logged as `[MOCK OTP] ...`
 * - `twilio`: real SMS through the Twilio Messages API
 *
 * Mock mode is fail-closed: a production process cannot start an OTP flow with
 * it, so a deployed storefront can never be served codes from the log path even
 * if the variable is missing or mis-set.
 */
export function readSmsProviderName(): SmsProviderName {
  const configured = (process.env.OTP_PROVIDER ?? "mock").trim().toLowerCase()

  if (configured === "") {
    return "mock"
  }

  if (!(SMS_PROVIDER_NAMES as readonly string[]).includes(configured)) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `OTP_PROVIDER must be one of: ${SMS_PROVIDER_NAMES.join(", ")}`,
      "OTP_PROVIDER_NOT_SUPPORTED"
    )
  }

  return configured as SmsProviderName
}

export function assertMockSmsAllowed(): void {
  if (process.env.NODE_ENV === "production") {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "OTP_PROVIDER=mock is not allowed in production because it writes one-time codes to the application log. Set OTP_PROVIDER to a real provider.",
      "OTP_MOCK_FORBIDDEN_IN_PRODUCTION"
    )
  }
}

export function resolveSmsProvider(logger: Logger): SmsProvider {
  const name = readSmsProviderName()

  if (name === "mock") {
    assertMockSmsAllowed()
    return new MockSmsProvider(logger)
  }

  if (name === "twilio") {
    return new TwilioSmsProvider()
  }

  throw new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    `OTP_PROVIDER must be one of: ${SMS_PROVIDER_NAMES.join(", ")}`,
    "OTP_PROVIDER_NOT_SUPPORTED"
  )
}

export { MockSmsProvider } from "./mock-sms-provider"
export { TwilioSmsProvider } from "./twilio-sms-provider"
export * from "./types"
