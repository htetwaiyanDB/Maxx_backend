import { MedusaError } from "@medusajs/framework/utils"
import { buildOtpSmsBody, type SmsDeliveryResult, type SmsMessage, type SmsProvider } from "./types"

/**
 * Real delivery through the SMSPoh v3 REST API, the Myanmar SMS gateway used by
 * MaxX. Codes are still generated and checked by this backend, so the message
 * body carries the code and SMSPoh only has to deliver it - the SMSPoh "Verify"
 * product and its own code storage are deliberately not used.
 *
 * Spec: https://smspoh.com/developers/restful-sms-api-specification
 * - `POST {base}/send` with `Content-Type: application/json`
 * - Auth: `Authorization: Bearer base64(APIKey:APISecret)` (Basic auth carries
 *   the same base64 blob, so the two schemes are interchangeable)
 * - Body: `{ to, message, from, clientReference }`; `to` may start with `09`,
 *   `959` or `+959`, and `unicode: true` forces a unicode (UCS-2) message
 * - Success answers `201` with `{ "messages": [ { "messageId": "...", ... } ] }`
 * - Errors answer `{ "name": "...", "message": "...", "code": 0, "status": 401 }`
 */

export const SMSPOH_DEFAULT_BASE_URL = "https://v3.smspoh.com/api/rest"
/**
 * A normal send answers in well under a second, but the gateway occasionally
 * stalls for ~10s, so the abort has to sit well above that before the caller is
 * told the provider is unreachable.
 */
const SMSPOH_REQUEST_TIMEOUT_MS = 20_000

/** SMSPoh error text that means the recipient number cannot be used. */
const INVALID_RECIPIENT_PATTERN = /mobile|phone|recipient|number/i
/** SMSPoh error text that means the sender id / account is misconfigured. */
const INVALID_SENDER_PATTERN = /sender|from/i
/** SMSPoh error text that means the account ran out of SMS credit. */
const BALANCE_PATTERN = /balance|credit|insufficient|payment/i

export type SmspohSmsConfig = {
  apiKey: string
  apiSecret: string
  senderId: string
  baseUrl: string
}

export function readSmspohSmsConfig(
  env: Record<string, string | undefined> = process.env
): SmspohSmsConfig {
  const apiKey = env.SMSPOH_API_KEY?.trim()
  const apiSecret = env.SMSPOH_API_SECRET?.trim()
  const senderId = env.SMSPOH_SENDER_ID?.trim()
  const baseUrl = env.SMSPOH_BASE_URL?.trim() || SMSPOH_DEFAULT_BASE_URL

  if (!apiKey || !apiSecret || !senderId) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "SMS delivery is not configured. Set SMSPOH_API_KEY, SMSPOH_API_SECRET and SMSPOH_SENDER_ID (or set OTP_PROVIDER=mock).",
      "SMS_OTP_NOT_CONFIGURED"
    )
  }

  return { apiKey, apiSecret, senderId, baseUrl: baseUrl.replace(/\/+$/, "") }
}

/** SMSPoh v3 credentials are sent as `base64(APIKey:APISecret)`. */
export function smspohAuthToken(config: Pick<SmspohSmsConfig, "apiKey" | "apiSecret">): string {
  return Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")
}

/**
 * `OtpService` normalises numbers to E.164 (`+959...`). SMSPoh accepts `09`,
 * `959` and `+959` for domestic numbers but requires full E.164 (with the `+`)
 * for international ones, so only the Myanmar prefix loses its plus - that form
 * is what SMSPoh's own messages and `to` filter report back.
 */
export function toSmspohRecipient(phone: string): string {
  const trimmed = phone.trim()

  return trimmed.startsWith("+959") ? trimmed.slice(1) : trimmed
}

/** True when the body needs UCS-2 (`unicode: true`) rather than one GSM-7 segment. */
export function needsUnicodeSms(body: string): boolean {
  return !/^[\x20-\x7e]*$/.test(body)
}

export function buildSmspohPayload(message: SmsMessage, senderId: string): Record<string, unknown> {
  const body = buildOtpSmsBody(message)
  const payload: Record<string, unknown> = {
    to: toSmspohRecipient(message.to),
    message: body,
    from: senderId,
    clientReference: `maxx-otp-${message.purpose}`,
  }

  // The English body is plain ASCII, which SMSPoh sends as one GSM-7 segment.
  // Setting `unicode` keeps the behaviour correct if the copy later gains
  // Burmese text, which would otherwise need UCS-2 concatenation.
  if (needsUnicodeSms(body)) {
    payload.unicode = true
  }

  return payload
}

export function toSmspohSmsError(
  status: number,
  payload: Record<string, unknown> | null
): MedusaError {
  const detail =
    typeof payload?.message === "string" && payload.message.trim().length > 0
      ? payload.message.trim()
      : `SMSPoh responded with HTTP ${status}`

  // Invalid credentials, a disabled credential, or a request from an IP outside
  // the account whitelist. This is an operator problem, not a customer one.
  if (status === 401 || status === 403) {
    return new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `SMSPoh rejected the API credentials: ${detail}. Check SMSPOH_API_KEY, SMSPOH_API_SECRET and the account IP whitelist.`,
      "SMS_OTP_NOT_CONFIGURED"
    )
  }

  if (status === 429) {
    return new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Too many SMS verification requests for this number. Try again later.",
      "OTP_TOO_MANY_REQUESTS"
    )
  }

  if (BALANCE_PATTERN.test(detail)) {
    return new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The SMS account cannot send right now: ${detail}`,
      "OTP_PROVIDER_ERROR"
    )
  }

  if (INVALID_RECIPIENT_PATTERN.test(detail)) {
    return new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The phone number cannot receive an SMS code: ${detail}`,
      "OTP_INVALID_PHONE_NUMBER"
    )
  }

  if (INVALID_SENDER_PATTERN.test(detail)) {
    return new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The SMS sender is not usable on this SMSPoh account: ${detail}. Check SMSPOH_SENDER_ID.`,
      "SMS_OTP_NOT_CONFIGURED"
    )
  }

  if (status >= 500) {
    return new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `The SMS provider is unavailable: ${detail}`,
      "OTP_PROVIDER_UNAVAILABLE"
    )
  }

  return new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    `SMS provider error: ${detail}`,
    "OTP_PROVIDER_ERROR"
  )
}

/** Reads `messages[0].messageId`, falling back to a flat `messageId` shape. */
export function extractSmspohMessageId(payload: Record<string, unknown> | null): string | null {
  const first = Array.isArray(payload?.messages) ? payload.messages[0] : null
  const candidate =
    (first as Record<string, unknown> | null)?.messageId ?? payload?.messageId ?? null

  return typeof candidate === "string" && candidate.length > 0 ? candidate : null
}

/**
 * SMSPoh reports some rejections inside an HTTP 200 response, one entry per
 * recipient: `{ "messages": [ { "status": false, "message": "Invalid Sender ID",
 * "data": "MaxX" } ] }`. That happens for example when the configured sender id
 * is not approved on the account, so the body is checked before a send counts as
 * delivered - otherwise the login would look successful while no SMS went out.
 */
export function extractSmspohMessageFailure(payload: Record<string, unknown> | null): string | null {
  const first = Array.isArray(payload?.messages) ? payload.messages[0] : null
  if (!first || typeof first !== "object") {
    return null
  }

  const record = first as Record<string, unknown>
  if (record.status !== false) {
    return null
  }

  const reason =
    typeof record.message === "string" && record.message.trim().length > 0
      ? record.message.trim()
      : "SMSPoh rejected the message"
  const subject = typeof record.data === "string" && record.data.trim().length > 0
    ? ` (${record.data.trim()})`
    : ""

  return `${reason}${subject}`
}

export class SmspohSmsProvider implements SmsProvider {
  readonly name = "smspoh"

  async send(message: SmsMessage): Promise<SmsDeliveryResult> {
    const config = readSmspohSmsConfig()

    let response: Response
    try {
      response = await fetch(`${config.baseUrl}/send`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${smspohAuthToken(config)}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify(buildSmspohPayload(message, config.senderId)),
        signal: AbortSignal.timeout(SMSPOH_REQUEST_TIMEOUT_MS),
      })
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "The SMS provider is unreachable. Try again later.",
        "OTP_PROVIDER_UNAVAILABLE"
      )
    }

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null

    if (!response.ok) {
      throw toSmspohSmsError(response.status, payload)
    }

    const inlineFailure = extractSmspohMessageFailure(payload)
    if (inlineFailure) {
      throw toSmspohSmsError(response.status, { message: inlineFailure })
    }

    return { provider: this.name, message_id: extractSmspohMessageId(payload), channel: "sms" }
  }
}
