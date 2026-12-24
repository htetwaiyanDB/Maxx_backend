/**
 * Phone verification is SMS-only. Purposes are stored on the challenge so a
 * verified challenge cannot be replayed for a different flow:
 * - `login` signs the customer in (and creates the account on first use)
 * - `guest_order` only proves the number for a guest checkout, no session
 * - `account_recovery` signs in a returning customer who lost their session
 */
export const OTP_PURPOSES = ["login", "guest_order", "account_recovery"] as const

export type OtpPurpose = (typeof OTP_PURPOSES)[number]

export const DEFAULT_OTP_PURPOSE: OtpPurpose = "login"

/** 6 digits, generated with `crypto.randomInt` - never `Math.random`. */
export const OTP_CODE_LENGTH = 6

export const OTP_CODE_PATTERN = /^\d{6}$/

export const OTP_CHALLENGE_TTL_MINUTES = 10

export const OTP_RESEND_COOLDOWN_SECONDS = 60

export const OTP_MAX_SENDS_PER_HOUR = 5

export const OTP_MAX_SENDS_PER_IP_PER_HOUR = 30

export const OTP_MAX_ATTEMPTS = 5

export function isOtpPurpose(value: unknown): value is OtpPurpose {
  return typeof value === "string" && (OTP_PURPOSES as readonly string[]).includes(value)
}
