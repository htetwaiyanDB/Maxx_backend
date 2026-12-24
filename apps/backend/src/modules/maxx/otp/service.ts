import type { Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import type MaxxModuleService from "../service"
import { generateOtpCode, hashOtpCode, matchesOtpCode } from "./code"
import {
  OTP_CHALLENGE_TTL_MINUTES,
  OTP_CODE_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS_PER_HOUR,
  OTP_MAX_SENDS_PER_IP_PER_HOUR,
  OTP_RESEND_COOLDOWN_SECONDS,
  type OtpPurpose,
} from "./constants"
import { isRemoteOtpProvider } from "./providers/types"
import type { OtpProvider, RemoteOtpProvider } from "./providers/types"
import {
  isOtpConsoleEchoEnabled,
  renderDelegatedOtpTerminalBlock,
  renderOtpTerminalBlock,
  writeOtpEchoFile,
} from "./providers/console-echo"

/**
 * Generates, stores, delivers and checks SMS one-time codes.
 *
 * With an `SmsProvider` (`mock`, `smspoh`) only a keyed hash of the code is
 * persisted: the plain code exists in memory for the length of one `sendOtp`
 * call and is handed to the provider, and verification compares the submitted
 * code against the stored hash.
 *
 * A `RemoteOtpProvider` (`smspoh-verify`) owns the code instead: the gateway
 * generates it, so nothing is hashed here - the challenge stores the gateway
 * request id in `metadata` and verification asks the gateway. That is the only
 * mode that delivers a usable code while the SMSPoh account is on the demo
 * plan, where the plain send API replaces every body with "This is a test
 * message from SMSPoh".
 */

const HOUR_IN_MS = 60 * 60 * 1000

export type OtpServiceDependencies = {
  service: MaxxModuleService
  /** Required for `sendOtp`; verification needs it when the provider owns the code. */
  provider?: OtpProvider
  logger?: Logger
}

export type SendOtpInput = {
  phone: string
  purpose: OtpPurpose
  ip_address?: string | null
  device_id?: string | null
}

export type SendOtpResult = {
  id: string
  phone_number: string
  purpose: OtpPurpose
  attempts: number
  max_attempts: number
  expires_at: string
  resend_after_seconds: number
  provider: string
  message_id: string | null
}

export type VerifyOtpInput = {
  challenge_id: string
  phone: string
  code: string
  /** Optional guard: reject when the client expects a different flow. */
  purpose?: OtpPurpose
}

export type VerifyOtpResult = {
  id: string
  phone_number: string
  purpose: OtpPurpose
  attempts: number
  max_attempts: number
  expires_at: string
  verified_at: string
  /** Attempts before the successful check, so a failed sign-in can be rolled back. */
  attempts_before: number
}

export class OtpService {
  private readonly service: MaxxModuleService
  private readonly provider?: OtpProvider
  private readonly logger?: Logger

  constructor(dependencies: OtpServiceDependencies) {
    this.service = dependencies.service
    this.provider = dependencies.provider
    this.logger = dependencies.logger
  }

  /**
   * Creates a challenge and asks the provider to deliver it. A delivery failure
   * deletes the challenge so an undelivered code can never be used.
   */
  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const provider = this.provider
    if (!provider) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "No SMS provider was configured for OTP delivery.",
        "OTP_PROVIDER_MISSING"
      )
    }

    const phoneNumber = await this.service.normalizePhone(input.phone)
    const purpose = input.purpose

    await this.assertSendAllowed(phoneNumber, purpose, input.ip_address ?? null)
    await this.supersedeOpenChallenges(phoneNumber, purpose)

    // A gateway-owned OTP (SMSPoh Verify) never sees a locally generated code,
    // so it takes its own path: no hash to store, the request id goes instead.
    if (isRemoteOtpProvider(provider)) {
      return this.sendRemoteOtp(provider, phoneNumber, purpose, input)
    }

    const code = generateOtpCode()
    const expiresAt = new Date(Date.now() + OTP_CHALLENGE_TTL_MINUTES * 60 * 1000)
    const created = await this.service.createOtpChallenges({
      phone_number: phoneNumber,
      code_hash: hashOtpCode({ code, phone_number: phoneNumber, purpose }),
      purpose,
      max_attempts: OTP_MAX_ATTEMPTS,
      expires_at: expiresAt,
      verified_at: null,
      is_used: false,
      ip_address: input.ip_address ?? null,
      device_id: input.device_id ?? null,
      metadata: { provider: provider.name, channel: "sms" },
    })
    const record = Array.isArray(created) ? created[0] : created

    let delivery
    try {
      delivery = await provider.send({
        to: phoneNumber,
        code,
        purpose,
        expires_at: expiresAt,
        expires_in_minutes: OTP_CHALLENGE_TTL_MINUTES,
      })
    } catch (error) {
      await this.discardChallenge(record.id)
      throw error
    }

    // A real provider (e.g. `smspoh`) sends the SMS and never logs the code, so
    // local development would have nothing to read off the terminal. Echo the
    // delivered code when running outside production so the flow stays testable
    // without a phone. `mock` already printed it, so it is skipped here.
    if (provider.name !== "mock" && isOtpConsoleEchoEnabled()) {
      const echo = {
        to: phoneNumber,
        code,
        purpose,
        expires_at: expiresAt,
        expires_in_minutes: OTP_CHALLENGE_TTL_MINUTES,
      }
      this.logger?.info(renderOtpTerminalBlock(echo))
      writeOtpEchoFile(echo)
    }

    return {
      id: record.id,
      phone_number: record.phone_number,
      purpose: record.purpose as OtpPurpose,
      attempts: record.attempts,
      max_attempts: record.max_attempts,
      expires_at: new Date(record.expires_at).toISOString(),
      resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
      provider: delivery.provider,
      message_id: delivery.message_id,
    }
  }

  /**
   * Gateway-owned OTP: SMSPoh generates the digits, so the row keeps no hash -
   * the request id in `metadata` is what verification needs. A refused request
   * deletes the challenge, exactly like a failed send.
   */
  private async sendRemoteOtp(
    provider: RemoteOtpProvider,
    phoneNumber: string,
    purpose: OtpPurpose,
    input: SendOtpInput
  ): Promise<SendOtpResult> {
    const expiresAt = new Date(Date.now() + OTP_CHALLENGE_TTL_MINUTES * 60 * 1000)
    const created = await this.service.createOtpChallenges({
      phone_number: phoneNumber,
      code_hash: null,
      purpose,
      max_attempts: OTP_MAX_ATTEMPTS,
      expires_at: expiresAt,
      verified_at: null,
      is_used: false,
      ip_address: input.ip_address ?? null,
      device_id: input.device_id ?? null,
      metadata: { provider: provider.name, channel: "sms" },
    })
    const record = Array.isArray(created) ? created[0] : created

    let requested
    try {
      requested = await provider.requestOtp({
        to: phoneNumber,
        ttl_seconds: OTP_CHALLENGE_TTL_MINUTES * 60,
        code_length: OTP_CODE_LENGTH,
        max_attempts: OTP_MAX_ATTEMPTS,
      })
    } catch (error) {
      await this.discardChallenge(record.id)
      throw error
    }

    await this.service.updateOtpChallenges({
      id: record.id,
      metadata: {
        provider: provider.name,
        channel: "sms",
        provider_request_id: requested.request_id,
      },
    })

    // There is no code to echo - the gateway keeps it - so the dev line only
    // records which gateway request a customer has to answer.
    if (isOtpConsoleEchoEnabled()) {
      this.logger?.info(
        renderDelegatedOtpTerminalBlock({
          to: phoneNumber,
          purpose,
          provider: provider.name,
          request_id: requested.request_id,
          expires_at: expiresAt,
        })
      )
    }

    return {
      id: record.id,
      phone_number: record.phone_number,
      purpose: record.purpose as OtpPurpose,
      attempts: record.attempts,
      max_attempts: record.max_attempts,
      expires_at: new Date(record.expires_at).toISOString(),
      resend_after_seconds: OTP_RESEND_COOLDOWN_SECONDS,
      provider: requested.provider,
      message_id: null,
    }
  }

  /**
   * Checks a submitted code and consumes the challenge on success. Wrong codes
   * increment `attempts`; a used, superseded, expired or exhausted challenge is
   * refused before the hash comparison.
   */
  async verifyOtp(input: VerifyOtpInput): Promise<VerifyOtpResult> {
    const phoneNumber = await this.service.normalizePhone(input.phone)
    const challenges = await this.service.listOtpChallenges({ id: input.challenge_id }, { take: 1 })
    const challenge = challenges[0]

    if (!challenge) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "SMS challenge not found.",
        "OTP_CHALLENGE_NOT_FOUND"
      )
    }

    if (challenge.phone_number !== phoneNumber) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The SMS challenge does not belong to this phone number.",
        "OTP_CHALLENGE_PHONE_MISMATCH"
      )
    }

    if (input.purpose && challenge.purpose !== input.purpose) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `This SMS code was issued for ${challenge.purpose}, not ${input.purpose}.`,
        "OTP_PURPOSE_MISMATCH"
      )
    }

    if (challenge.verified_at || challenge.is_used) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This SMS code was already used. Request a new code.",
        "OTP_ALREADY_VERIFIED"
      )
    }

    if (challenge.attempts >= challenge.max_attempts) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Too many incorrect codes for this challenge. Request a new code.",
        "OTP_TOO_MANY_ATTEMPTS"
      )
    }

    if (new Date(challenge.expires_at).getTime() <= Date.now()) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This SMS code has expired. Request a new code.",
        "OTP_EXPIRED"
      )
    }

    const attemptsBefore = challenge.attempts
    const attempts = attemptsBefore + 1

    const codeAccepted = await this.checkSubmittedCode({
      code_hash: challenge.code_hash,
      purpose: challenge.purpose,
      metadata: challenge.metadata,
      phone_number: phoneNumber,
      code: input.code,
    })

    if (!codeAccepted) {
      await this.service.updateOtpChallenges({ id: challenge.id, attempts })

      const remaining = Math.max(challenge.max_attempts - attempts, 0)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        remaining > 0
          ? `The SMS code is incorrect. ${remaining} attempt${remaining === 1 ? "" : "s"} left.`
          : "The SMS code is incorrect and no attempts are left. Request a new code.",
        "OTP_INVALID_CODE"
      )
    }

    const verifiedAt = new Date()
    await this.service.updateOtpChallenges({
      id: challenge.id,
      attempts,
      verified_at: verifiedAt,
      is_used: true,
    })

    return {
      id: challenge.id,
      phone_number: phoneNumber,
      purpose: challenge.purpose as OtpPurpose,
      attempts,
      max_attempts: challenge.max_attempts,
      expires_at: new Date(challenge.expires_at).toISOString(),
      verified_at: verifiedAt.toISOString(),
      attempts_before: attemptsBefore,
    }
  }

  /**
   * Two ways to accept a code: compare it with the stored hash when this backend
   * generated it, or ask the gateway when it owns the code (`smspoh-verify`).
   * A wrong code returns `false` so the caller counts the attempt; a challenge
   * that cannot be checked at all is a configuration error, not a wrong code.
   */
  private async checkSubmittedCode(input: {
    code_hash: string | null
    purpose: string
    metadata: unknown
    phone_number: string
    code: string
  }): Promise<boolean> {
    const providerRequestId = readProviderRequestId(input.metadata)

    if (providerRequestId) {
      const provider = this.provider
      if (!isRemoteOtpProvider(provider)) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "This SMS code was issued by an OTP gateway that is no longer configured. Restore OTP_PROVIDER to the provider that sent it, or request a new code.",
          "OTP_PROVIDER_MISMATCH"
        )
      }

      const result = await provider.verifyOtp({ request_id: providerRequestId, code: input.code })
      return result.verified
    }

    if (typeof input.code_hash !== "string" || input.code_hash.length === 0) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "This SMS challenge has no code to check. Request a new code.",
        "OTP_CHALLENGE_NOT_VERIFIABLE"
      )
    }

    return matchesOtpCode({
      code: input.code,
      phone_number: input.phone_number,
      purpose: input.purpose as OtpPurpose,
      hash: input.code_hash,
    })
  }

  /** Enforce both per-number and cross-number limits before contacting the SMS provider. */
  private async assertSendAllowed(phoneNumber: string, purpose: OtpPurpose, ipAddress: string | null): Promise<void> {
    const [recentChallenges] = await this.service.listAndCountOtpChallenges(
      { phone_number: phoneNumber, purpose },
      { take: OTP_MAX_SENDS_PER_HOUR + 50, order: { created_at: "DESC" } }
    )

    const now = Date.now()
    const lastCreatedAt = recentChallenges[0]?.created_at
    if (lastCreatedAt) {
      const elapsedMs = now - new Date(lastCreatedAt).getTime()
      const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000
      if (elapsedMs < cooldownMs) {
        const waitSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000)
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `A code was just sent to this number. Request a new one in ${waitSeconds} seconds.`,
          "OTP_RESEND_COOLDOWN"
        )
      }
    }

    const sentInLastHour = recentChallenges.filter(
      (challenge) => new Date(challenge.created_at).getTime() > now - HOUR_IN_MS
    ).length
    if (sentInLastHour >= OTP_MAX_SENDS_PER_HOUR) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Too many codes requested for this number. Try again later.",
        "OTP_TOO_MANY_REQUESTS"
      )
    }

    if (ipAddress) {
      const [, sentFromIpInLastHour] = await this.service.listAndCountOtpChallenges({
        ip_address: ipAddress,
        created_at: { $gte: new Date(now - HOUR_IN_MS) },
      })
      if (sentFromIpInLastHour >= OTP_MAX_SENDS_PER_IP_PER_HOUR) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Too many codes requested from this network. Try again later.",
          "OTP_TOO_MANY_REQUESTS"
        )
      }
    }
  }

  /**
   * A new code invalidates the older unused ones for the same number and
   * purpose, so an earlier SMS cannot be replayed after a resend.
   */
  private async supersedeOpenChallenges(phoneNumber: string, purpose: OtpPurpose): Promise<void> {
    const openChallenges = await this.service.listOtpChallenges({
      phone_number: phoneNumber,
      purpose,
      is_used: false,
      verified_at: null,
    })

    if (openChallenges.length === 0) {
      return
    }

    await this.service.updateOtpChallenges(
      openChallenges.map((challenge) => ({ id: challenge.id, is_used: true }))
    )
  }

  private async discardChallenge(challengeId: string): Promise<void> {
    try {
      await this.service.deleteOtpChallenges(challengeId)
    } catch (error) {
      this.logger?.warn(
        `Could not discard undelivered OTP challenge ${challengeId}: ${
          error instanceof Error ? error.message : "unknown error"
        }`
      )
    }
  }
}

/**
 * The gateway request id stored by `smspoh-verify`. `metadata` is free-form
 * jsonb, so it is read defensively: anything that is not a non-empty string
 * means "this challenge was not issued by a gateway".
 */
function readProviderRequestId(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") {
    return null
  }

  const value = (metadata as Record<string, unknown>).provider_request_id

  return typeof value === "string" && value.length > 0 ? value : null
}
