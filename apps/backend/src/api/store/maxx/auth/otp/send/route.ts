import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  DEFAULT_OTP_PURPOSE,
  isOtpPurpose,
  OTP_CHALLENGE_TTL_MINUTES,
  OTP_PURPOSES,
  OTP_RESEND_COOLDOWN_SECONDS,
} from "../../../../../../modules/maxx/otp"
import { sendPhoneOtpWorkflow } from "../../../../../../workflows/maxx/send-phone-otp"

/**
 * Generates the code and asks the configured provider to deliver it. The plain
 * code is never part of this response: with `OTP_PROVIDER=mock` it is written to
 * the backend log as `[MOCK OTP] ...`, which is the only place it appears.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, unknown>

  if (typeof body.phone !== "string" || body.phone.trim().length === 0) {
    return res.status(400).json({ code: "INVALID_PHONE_NUMBER", message: "phone is required" })
  }

  const purpose = body.purpose === undefined || body.purpose === null ? DEFAULT_OTP_PURPOSE : body.purpose
  if (!isOtpPurpose(purpose)) {
    return res.status(400).json({
      code: "INVALID_OTP_PURPOSE",
      message: `purpose must be one of: ${OTP_PURPOSES.join(", ")}`,
    })
  }

  const deviceId = typeof body.device_id === "string" ? body.device_id.trim() : null
  if (deviceId && deviceId.length > 128) {
    return res.status(400).json({ code: "INVALID_DEVICE_ID", message: "device_id must be at most 128 characters" })
  }

  const { result } = await sendPhoneOtpWorkflow(req.scope).run({
    input: {
      phone: body.phone,
      purpose,
      ip_address: req.ip ?? null,
      device_id: deviceId,
    },
  })

  res.status(201).json({
    challenge: result.challenge,
    expires_in_seconds: OTP_CHALLENGE_TTL_MINUTES * 60,
    resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
  })
}

