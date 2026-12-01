import { MedusaError } from "@medusajs/framework/utils"
import { smspohAuthToken, toSmspohRecipient, toSmspohSmsError } from "./smspoh-sms-provider"
import type {
  RemoteOtpProvider,
  RemoteOtpRequestInput,
  RemoteOtpRequestResult,
  RemoteOtpVerifyInput,
  RemoteOtpVerifyResult,
} from "./types"

/**
 * Delivery through the SMSPoh Verify (OTP) product instead of the plain send
 * API.
 *
 * Why this exists: a Free (unverified) SMSPoh account may only use the demo
 * sender ids, and on those the send API throws the body away - the handset gets
 * "This is a test message from SMSPoh" instead of the code, and a branded
 * sender id is refused with `Invalid Sender ID`. The Verify product keeps
 * working on the same account: it generates the digits, sends them and checks
 * them for us. The trade-off is that SMSPoh owns the code and fixes the text
 * ("Your Test OTP is 123456" plus the demo footer), so `template` and `brand`
 * are ignored until the account is upgraded.
 *
 * Spec: https://smspoh.com/developers/verify-api
 * - `POST {base}/request?from&to&brand&ttl&pinLength&maxInvalidAttempts`
 *   answers `201` with `{ channel, requestId, to, createdAt, expireAt }`
 * - `POST {base}/verify?requestId&code` answers `201` when the code matches and
 *   `400` (`OTP Code is invalid`) when it does not
 * - Auth is the same v3 credential as the send API, passed as `accessToken`
 */

export const SMSPOH_VERIFY_DEFAULT_BASE_URL = "https://v3.smspoh.com/api/otp"

/** Same reasoning as the send API: the gateway occasionally stalls for ~10s. */
const SMSPOH_VERIFY_TIMEOUT_MS = 20_000

/** SMSPoh text for "the submitted digits are wrong". */
const INVALID_CODE_PATTERN = /code.*(invalid|incorrect|wrong)|(invalid|incorrect|wrong).*code/i
/** SMSPoh text for an unknown, used or expired request id. */
const STALE_REQUEST_PATTERN = /request.*(invalid|expired|not found)|(invalid|expired|not found).*request/i

export type SmspohVerifyConfig = {
  apiKey: string
  apiSecret: string
  senderId: string
  /** Shown inside the message on a verified account; ignored on the demo plan. */
  brand: string
  baseUrl: string
}

export function readSmspohVerifyConfig(
  env: Record<string, string | undefined> = process.env
): SmspohVerifyConfig {
  const apiKey = env.SMSPOH_API_KEY?.trim()
  const apiSecret = env.SMSPOH_API_SECRET?.trim()
  const senderId = env.SMSPOH_SENDER_ID?.trim()
  const brand = env.SMSPOH_BRAND?.trim() || "MaxX"
  const baseUrl = env.SMSPOH_VERIFY_BASE_URL?.trim() || SMSPOH_VERIFY_DEFAULT_BASE_URL

  if (!apiKey || !apiSecret || !senderId) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "SMS delivery is not configured. Set SMSPOH_API_KEY, SMSPOH_API_SECRET and SMSPOH_SENDER_ID (or set OTP_PROVIDER=mock).",
      "SMS_OTP_NOT_CONFIGURED"
    )
  }

  return { apiKey, apiSecret, senderId, brand, baseUrl: baseUrl.replace(/\/+$/, "") }
}

export class SmspohVerifyOtpProvider implements RemoteOtpProvider {
  readonly name = "smspoh-verify"

  async requestOtp(input: RemoteOtpRequestInput): Promise<RemoteOtpRequestResult> {
    const config = readSmspohVerifyConfig()

    const response = await this.post("/request", config.baseUrl, {
      from: config.senderId,
      to: toSmspohRecipient(input.to),
      brand: config.brand,
      ttl: String(input.ttl_seconds),
      pinLength: String(input.code_length),
      maxInvalidAttempts: String(input.max_attempts),
      accessToken: smspohAuthToken(config),
    })

    const payload = await readJson(response)
    if (!response.ok) {
      throw toSmspohSmsError(response.status, payload)
    }

    const requestId = payload?.requestId
    if (typeof requestId !== "number" && typeof requestId !== "string") {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "SMSPoh accepted the OTP request but returned no request id, so the code cannot be checked.",
        "OTP_PROVIDER_ERROR"
      )
    }

    return {
      provider: this.name,
      request_id: String(requestId),
      channel: "sms",
      expires_at: typeof payload?.expireAt === "string" ? payload.expireAt : null,
    }
  }

  async verifyOtp(input: RemoteOtpVerifyInput): Promise<RemoteOtpVerifyResult> {
    const config = readSmspohVerifyConfig()

    const response = await this.post("/verify", config.baseUrl, {
      requestId: input.request_id,
      code: input.code,
      accessToken: smspohAuthToken(config),
    })

    const payload = await readJson(response)
    if (response.ok) {
      return { verified: true }
    }

    const detail = readMessage(payload) ?? `SMSPoh responded with HTTP ${response.status}`

    // A wrong code is a customer mistake: report it so `OtpService` can count the
    // attempt instead of failing the whole request.
    if (INVALID_CODE_PATTERN.test(detail)) {
      return { verified: false }
    }

    if (response.status === 400 || response.status === 404 || STALE_REQUEST_PATTERN.test(detail)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This SMS code has expired or was already used. Request a new code.",
        "OTP_EXPIRED"
      )
    }

    throw toSmspohSmsError(response.status, payload)
  }

  /** Both Verify endpoints are `POST` with query parameters and no body. */
  private async post(
    path: string,
    baseUrl: string,
    params: Record<string, string>
  ): Promise<Response> {
    const query = new URLSearchParams(params)

    try {
      return await fetch(`${baseUrl}${path}?${query.toString()}`, {
        method: "POST",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(SMSPOH_VERIFY_TIMEOUT_MS),
      })
    } catch {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "The SMS provider is unreachable. Try again later.",
        "OTP_PROVIDER_UNAVAILABLE"
      )
    }
  }
}

function readMessage(payload: Record<string, unknown> | null): string | null {
  return typeof payload?.message === "string" && payload.message.trim().length > 0
    ? payload.message.trim()
    : null
}

async function readJson(response: Response): Promise<Record<string, unknown> | null> {
  return (await response.json().catch(() => null)) as Record<string, unknown> | null
}
