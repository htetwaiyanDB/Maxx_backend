import type { OtpPurpose } from "../constants"

/**
 * Provider-agnostic SMS contract. The OTP code is generated and verified by
 * `OtpService`; a provider only has to deliver one text message. Swapping
 * SMSPoh for another gateway means adding one class that implements
 * `SmsProvider` and registering it in `providers/index.ts` - no change to the
 * workflows, routes or storage.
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

/**
 * A provider that cannot carry a code generated here because it runs the whole
 * OTP lifecycle itself: it generates the digits, stores them on the gateway and
 * checks them when we ask.
 *
 * `smspoh-verify` is the reason this exists. On a Free (unverified) SMSPoh
 * account the plain send API replaces every body with "This is a test message
 * from SMSPoh", while the Verify product still delivers a working code - it
 * just decides the text ("Your Test OTP is 123456") and ignores a custom
 * template. So a real code only reaches the handset through that product until
 * the account is upgraded and a branded sender id is approved.
 */
export type RemoteOtpRequestInput = {
  to: string
  ttl_seconds: number
  code_length: number
  max_attempts: number
}

export type RemoteOtpRequestResult = {
  provider: string
  /** Gateway-side id needed to check the code later. */
  request_id: string
  channel: "sms"
  expires_at: string | null
}

export type RemoteOtpVerifyInput = {
  request_id: string
  code: string
}

export type RemoteOtpVerifyResult = {
  verified: boolean
}

export interface RemoteOtpProvider {
  readonly name: string
  requestOtp(input: RemoteOtpRequestInput): Promise<RemoteOtpRequestResult>
  verifyOtp(input: RemoteOtpVerifyInput): Promise<RemoteOtpVerifyResult>
}

/** What `OTP_PROVIDER` can resolve to. */
export type OtpProvider = SmsProvider | RemoteOtpProvider

export function isRemoteOtpProvider(provider: unknown): provider is RemoteOtpProvider {
  const candidate = provider as Partial<RemoteOtpProvider> | null | undefined

  return (
    !!candidate &&
    typeof candidate.requestOtp === "function" &&
    typeof candidate.verifyOtp === "function"
  )
}

export const SMS_PROVIDER_NAMES = ["mock", "smspoh", "smspoh-verify"] as const

export type SmsProviderName = (typeof SMS_PROVIDER_NAMES)[number]

export function isSmsProviderName(value: unknown): value is SmsProviderName {
  return typeof value === "string" && (SMS_PROVIDER_NAMES as readonly string[]).includes(value)
}

export function buildOtpSmsBody(message: SmsMessage): string {
  return `MaxX verification code: ${message.code}. It expires in ${message.expires_in_minutes} minutes. Do not share this code with anyone.`
}
