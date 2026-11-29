import { MedusaError } from "@medusajs/framework/utils"
import { buildOtpSmsBody, type SmsDeliveryResult, type SmsMessage, type SmsProvider } from "./types"

/**
 * Real delivery through the Twilio Programmable Messaging API. Codes are still
 * generated and checked by this backend, so the message body carries the code
 * and Twilio only has to deliver it (no Twilio Verify service required).
 */

const TWILIO_MESSAGES_BASE_URL = "https://api.twilio.com/2010-04-01/Accounts"
const TWILIO_REQUEST_TIMEOUT_MS = 10_000

type TwilioSmsConfig = {
  accountSid: string
  authToken: string
  from: string | null
  messagingServiceSid: string | null
}

function readTwilioSmsConfig(): TwilioSmsConfig {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim()
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim()
  const from = process.env.TWILIO_FROM_NUMBER?.trim() || null
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID?.trim() || null

  if (!accountSid || !authToken || (!from && !messagingServiceSid)) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "SMS delivery is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER or TWILIO_MESSAGING_SERVICE_SID (or set OTP_PROVIDER=mock).",
      "SMS_OTP_NOT_CONFIGURED"
    )
  }

  return { accountSid, authToken, from, messagingServiceSid }
}

export function toTwilioSmsError(
  status: number,
  payload: Record<string, unknown> | null
): MedusaError {
  const providerCode = typeof payload?.code === "number" ? payload.code : null
  const detail =
    typeof payload?.message === "string"
      ? payload.message
      : `Twilio Messages responded with HTTP ${status}`

  if (providerCode === 20429 || status === 429) {
    return new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Too many SMS verification requests for this number. Try again later.",
      "OTP_TOO_MANY_REQUESTS"
    )
  }

  if (providerCode === 21408) {
    return new MedusaError(
      MedusaError.Types.FORBIDDEN,
      `SMS delivery to this destination country is not enabled on the SMS account: ${detail}`,
      "OTP_COUNTRY_NOT_SUPPORTED"
    )
  }

  if (providerCode === 21608 || providerCode === 21610) {
    return new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `This phone number is not allowed to receive codes from the SMS account (trial accounts can only text numbers verified in the Twilio console): ${detail}`,
      "OTP_RECIPIENT_NOT_VERIFIED"
    )
  }

  if (providerCode === 21211 || providerCode === 21214 || providerCode === 21614) {
    return new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The phone number cannot receive an SMS code: ${detail}`,
      "OTP_INVALID_PHONE_NUMBER"
    )
  }

  return new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    `SMS provider error: ${detail}`,
    "OTP_PROVIDER_ERROR"
  )
}

export class TwilioSmsProvider implements SmsProvider {
  readonly name = "twilio"

  async send(message: SmsMessage): Promise<SmsDeliveryResult> {
    const config = readTwilioSmsConfig()
    const body = new URLSearchParams({ To: message.to, Body: buildOtpSmsBody(message) })

    if (config.messagingServiceSid) {
      body.set("MessagingServiceSid", config.messagingServiceSid)
    } else if (config.from) {
      body.set("From", config.from)
    }

    let response: Response
    try {
      response = await fetch(`${TWILIO_MESSAGES_BASE_URL}/${config.accountSid}/Messages.json`, {
        method: "POST",
        headers: {
          authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(TWILIO_REQUEST_TIMEOUT_MS),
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
      throw toTwilioSmsError(response.status, payload)
    }

    const messageId = typeof payload?.sid === "string" && payload.sid.length > 0 ? payload.sid : null

    return { provider: this.name, message_id: messageId, channel: "sms" }
  }
}
