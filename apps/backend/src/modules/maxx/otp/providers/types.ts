import type { OtpPurpose } from "../constants"

/**
 * Provider-agnostic SMS contract. The OTP code is generated and verified by
 * `OtpService`; a provider only has to deliver one text message. Swapping
 * Twilio for SMSPoh, Vonage or an internal gateway means adding one class that
 * implements `SmsProvider` and registering it in `providers/index.ts` - no
 * change to the workflows, routes or storage.
 */

export type SmsMessage = {
  to: string
  code: string
  purpose: OtpPurpose
  expires_at: Date
  expires_in_minutes: number
}

export type SmsDeliveryResult = {
  provider: string
  message_id: string | null
  channel: "sms"
}

export interface SmsProvider {
  readonly name: string
  send(message: SmsMessage): Promise<SmsDeliveryResult>
}

export const SMS_PROVIDER_NAMES = ["mock", "twilio"] as const

export type SmsProviderName = (typeof SMS_PROVIDER_NAMES)[number]

export function isSmsProviderName(value: unknown): value is SmsProviderName {
  return typeof value === "string" && (SMS_PROVIDER_NAMES as readonly string[]).includes(value)
}

export function buildOtpSmsBody(message: SmsMessage): string {
  return `MaxX verification code: ${message.code}. It expires in ${message.expires_in_minutes} minutes. Do not share this code with anyone.`
}
