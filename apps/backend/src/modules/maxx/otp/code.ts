import { createHmac, randomInt, timingSafeEqual } from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"
import { OTP_CODE_LENGTH } from "./constants"

/**
 * Codes are generated, hashed and compared by this backend instead of a
 * third-party verify service. A plain SHA-256 of a 6-digit code is trivially
 * brute-forceable, so the digest is an HMAC keyed with a server-side secret
 * (a "pepper") that never reaches the database. The phone number and purpose
 * are part of the signed message, so a leaked hash cannot be replayed for
 * another number or another flow.
 */

const MIN_CODE_LENGTH = 4
const MAX_CODE_LENGTH = 10

export function generateOtpCode(length: number = OTP_CODE_LENGTH): string {
  if (!Number.isInteger(length) || length < MIN_CODE_LENGTH || length > MAX_CODE_LENGTH) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `An OTP code must be ${MIN_CODE_LENGTH} to ${MAX_CODE_LENGTH} digits long.`,
      "OTP_INVALID_CODE_LENGTH"
    )
  }

  let code = ""
  for (let index = 0; index < length; index += 1) {
    code += String(randomInt(0, 10))
  }

  return code
}

/**
 * `OTP_HASH_SECRET` is the dedicated pepper. `JWT_SECRET` is the fallback so a
 * deployment that already signs customer tokens keeps working; both are server
 * only values, so neither can be read from the storefront.
 */
function resolveHashSecret(secret?: string): string {
  const value =
    secret?.trim() || process.env.OTP_HASH_SECRET?.trim() || process.env.JWT_SECRET?.trim()

  if (!value) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "OTP code hashing is not configured. Set OTP_HASH_SECRET (or JWT_SECRET).",
      "OTP_HASH_SECRET_NOT_CONFIGURED"
    )
  }

  return value
}

export type OtpCodeHashInput = {
  code: string
  phone_number: string
  purpose: string
}

export function hashOtpCode(input: OtpCodeHashInput, secret?: string): string {
  return createHmac("sha256", resolveHashSecret(secret))
    .update(`${input.phone_number}:${input.purpose}:${input.code}`)
    .digest("hex")
}

export type OtpCodeMatchInput = OtpCodeHashInput & {
  hash: string
  secret?: string
}

/** Constant-time comparison so a wrong code cannot be narrowed down by timing. */
export function matchesOtpCode(input: OtpCodeMatchInput): boolean {
  const expected = Buffer.from(
    hashOtpCode(
      { code: input.code, phone_number: input.phone_number, purpose: input.purpose },
      input.secret
    ),
    "hex"
  )
  const actual = Buffer.from(input.hash, "hex")

  if (expected.length !== actual.length) {
    return false
  }

  return timingSafeEqual(expected, actual)
}
