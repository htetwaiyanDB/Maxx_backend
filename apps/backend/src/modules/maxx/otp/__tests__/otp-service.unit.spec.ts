/// <reference types="jest" />

import type MaxxModuleService from "../../service"
import { hashOtpCode } from "../code"
import type { OtpPurpose } from "../constants"
import { OtpService } from "../service"
import type { SmsDeliveryResult, SmsMessage, SmsProvider } from "../providers/types"

type ChallengeRow = {
  id: string
  phone_number: string
  code_hash: string
  purpose: string
  attempts: number
  max_attempts: number
  expires_at: Date
  verified_at: Date | null
  is_used: boolean
  ip_address?: string | null
  device_id?: string | null
  metadata?: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
}

type Filters = Record<string, unknown>

/**
 * In-memory stand-in for the generated `MedusaService` methods, so the OTP rules
 * can be exercised without a database.
 */
class FakeMaxxService {
  rows: ChallengeRow[] = []
  private sequence = 0

  async normalizePhone(phone: string): Promise<string> {
    const normalized = phone.replace(/[\s()-]/g, "")
    if (!/^\+?[1-9]\d{7,14}$/.test(normalized)) {
      throw new Error("INVALID_PHONE_NUMBER")
    }
    return normalized.startsWith("+") ? normalized : `+${normalized}`
  }

  async listOtpChallenges(filters: Filters): Promise<ChallengeRow[]> {
    return this.rows.filter((row) => this.matches(row, filters))
  }

  async listAndCountOtpChallenges(filters: Filters): Promise<[ChallengeRow[], number]> {
    const matched = await this.listOtpChallenges(filters)
    return [matched, matched.length]
  }

  async createOtpChallenges(data: Partial<ChallengeRow>): Promise<ChallengeRow> {
    this.sequence += 1
    const now = new Date()
    const row: ChallengeRow = {
      id: `otp_${this.sequence}`,
      phone_number: data.phone_number as string,
      code_hash: data.code_hash as string,
      purpose: data.purpose as string,
      attempts: 0,
      max_attempts: data.max_attempts ?? 5,
      expires_at: data.expires_at as Date,
      verified_at: null,
      is_used: false,
      ip_address: data.ip_address ?? null,
      device_id: data.device_id ?? null,
      metadata: data.metadata ?? null,
      created_at: now,
      updated_at: now,
    }
    this.rows.push(row)
    return row
  }

  async updateOtpChallenges(
    input: Partial<ChallengeRow> | Partial<ChallengeRow>[]
  ): Promise<ChallengeRow[]> {
    const patches = Array.isArray(input) ? input : [input]
    const updated: ChallengeRow[] = []

    for (const patch of patches) {
      const row = this.rows.find((candidate) => candidate.id === patch.id)
      if (!row) continue
      Object.assign(row, patch, { updated_at: new Date() })
      updated.push(row)
    }

    return updated
  }

  async deleteOtpChallenges(id: string | string[]): Promise<void> {
    const ids = Array.isArray(id) ? id : [id]
    this.rows = this.rows.filter((row) => !ids.includes(row.id))
  }

  private matches(row: ChallengeRow, filters: Filters): boolean {
    return Object.entries(filters).every(
      ([key, value]) => (row as unknown as Record<string, unknown>)[key] === value
    )
  }
}

class FakeSmsProvider implements SmsProvider {
  readonly name = "mock"
  readonly sent: SmsMessage[] = []

  constructor(private readonly failure?: Error) {}

  async send(message: SmsMessage): Promise<SmsDeliveryResult> {
    this.sent.push(message)
    if (this.failure) throw this.failure
    return { provider: this.name, message_id: null, channel: "sms" }
  }
}

function buildService(provider?: SmsProvider) {
  const service = new FakeMaxxService()
  const otp = new OtpService({
    service: service as unknown as MaxxModuleService,
    provider,
  })
  return { fake: service, otp }
}

function hashFor(code: string, phone: string, purpose: OtpPurpose): string {
  return hashOtpCode({ code, phone_number: phone, purpose })
}

const PHONE = "+959123456789"

beforeAll(() => {
  process.env.OTP_HASH_SECRET = "unit-test-otp-secret"
})

describe("OtpService.sendOtp", () => {
  it("stores only a hash and lets the provider deliver the plain code", async () => {
    const provider = new FakeSmsProvider()
    const { fake, otp } = buildService(provider)

    const result = await otp.sendOtp({ phone: PHONE, purpose: "login", ip_address: "127.0.0.1" })

    expect(fake.rows).toHaveLength(1)
    const [row] = fake.rows
    expect(row.phone_number).toBe(PHONE)
    expect(row.code_hash).toHaveLength(64)
    expect(row.is_used).toBe(false)
    expect(row.metadata).toEqual({ provider: "mock", channel: "sms" })
    expect(row.expires_at.getTime()).toBeGreaterThan(Date.now())

    expect(provider.sent).toHaveLength(1)
    const code = provider.sent[0].code
    expect(code).toMatch(/^\d{6}$/)
    expect(row.code_hash).not.toContain(code)
    expect(row.code_hash).toBe(hashFor(code, PHONE, "login"))

    expect(result.id).toBe(row.id)
    expect(result.resend_after_seconds).toBe(60)
    expect(result.message_id).toBeNull()
    expect(JSON.stringify(result)).not.toContain(code)
  })

  it("normalises the phone number before storing it", async () => {
    const { fake, otp } = buildService(new FakeSmsProvider())

    await otp.sendOtp({ phone: "+959 912-345-678", purpose: "login" })

    expect(fake.rows[0].phone_number).toBe("+959912345678")
  })

  it("refuses a second code within the cooldown window", async () => {
    const { otp } = buildService(new FakeSmsProvider())

    await otp.sendOtp({ phone: PHONE, purpose: "login" })

    await expect(otp.sendOtp({ phone: PHONE, purpose: "login" })).rejects.toMatchObject({
      code: "OTP_RESEND_COOLDOWN",
    })
  })

  it("caps sends per hour for the same number and purpose", async () => {
    const { fake, otp } = buildService(new FakeSmsProvider())

    for (let index = 0; index < 5; index += 1) {
      fake.rows.push({
        id: `old_${index}`,
        phone_number: PHONE,
        code_hash: "hash",
        purpose: "login",
        attempts: 0,
        max_attempts: 5,
        expires_at: new Date(),
        verified_at: null,
        is_used: true,
        created_at: new Date(Date.now() - (index + 2) * 60 * 1000),
        updated_at: new Date(),
      })
    }

    await expect(otp.sendOtp({ phone: PHONE, purpose: "login" })).rejects.toMatchObject({
      code: "OTP_TOO_MANY_REQUESTS",
    })
  })

  it("supersedes the previous unused codes for the same number and purpose", async () => {
    const { fake, otp } = buildService(new FakeSmsProvider())

    const first = await otp.sendOtp({ phone: PHONE, purpose: "login" })
    fake.rows[0].created_at = new Date(Date.now() - 61_000)

    const second = await otp.sendOtp({ phone: PHONE, purpose: "login" })

    expect(first.id).not.toBe(second.id)
    expect(fake.rows.find((row) => row.id === first.id)?.is_used).toBe(true)
    expect(fake.rows.find((row) => row.id === second.id)?.is_used).toBe(false)
  })

  it("keeps codes for other purposes valid", async () => {
    const { fake, otp } = buildService(new FakeSmsProvider())

    const login = await otp.sendOtp({ phone: PHONE, purpose: "login" })
    fake.rows[0].created_at = new Date(Date.now() - 61_000)
    await otp.sendOtp({ phone: PHONE, purpose: "guest_order" })

    expect(fake.rows.find((row) => row.id === login.id)?.is_used).toBe(false)
  })

  it("discards the challenge when delivery fails", async () => {
    const failure = Object.assign(new Error("provider down"), { code: "OTP_PROVIDER_UNAVAILABLE" })
    const { fake, otp } = buildService(new FakeSmsProvider(failure))

    await expect(otp.sendOtp({ phone: PHONE, purpose: "login" })).rejects.toMatchObject({
      code: "OTP_PROVIDER_UNAVAILABLE",
    })
    expect(fake.rows).toHaveLength(0)
  })

  it("requires a provider", async () => {
    const { otp } = buildService()

    await expect(otp.sendOtp({ phone: PHONE, purpose: "login" })).rejects.toMatchObject({
      code: "OTP_PROVIDER_MISSING",
    })
  })
})

describe("OtpService.verifyOtp", () => {
  async function sendCode(purpose: OtpPurpose = "login") {
    const provider = new FakeSmsProvider()
    const { fake, otp } = buildService(provider)
    const challenge = await otp.sendOtp({ phone: PHONE, purpose })
    return { fake, otp, challenge, code: provider.sent[0].code }
  }

  it("consumes the challenge when the code matches", async () => {
    const { fake, otp, challenge, code } = await sendCode()

    const result = await otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })

    const row = fake.rows[0]
    expect(row.attempts).toBe(1)
    expect(row.is_used).toBe(true)
    expect(row.verified_at).toBeInstanceOf(Date)
    expect(result.id).toBe(challenge.id)
    expect(result.attempts_before).toBe(0)
    expect(result.verified_at).toBe(row.verified_at?.toISOString())
  })

  it("refuses to reuse a verified challenge", async () => {
    const { otp, challenge, code } = await sendCode()
    await otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })
    ).rejects.toMatchObject({ code: "OTP_ALREADY_VERIFIED" })
  })

  it("counts a wrong code as an attempt", async () => {
    const { fake, otp, challenge } = await sendCode()

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code: "000000" })
    ).rejects.toMatchObject({ code: "OTP_INVALID_CODE" })

    expect(fake.rows[0].attempts).toBe(1)
    expect(fake.rows[0].is_used).toBe(false)
    expect(fake.rows[0].verified_at).toBeNull()
  })

  it("still accepts the right code after a wrong attempt", async () => {
    const { fake, otp, challenge, code } = await sendCode()
    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code: "000000" })
    ).rejects.toMatchObject({ code: "OTP_INVALID_CODE" })

    const result = await otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })

    expect(result.attempts).toBe(2)
    expect(fake.rows[0].is_used).toBe(true)
  })

  it("blocks verification once max attempts are used", async () => {
    const { fake, otp, challenge, code } = await sendCode()
    fake.rows[0].attempts = fake.rows[0].max_attempts

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })
    ).rejects.toMatchObject({ code: "OTP_TOO_MANY_ATTEMPTS" })
  })

  it("refuses an expired code", async () => {
    const { fake, otp, challenge, code } = await sendCode()
    fake.rows[0].expires_at = new Date(Date.now() - 1000)

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })
    ).rejects.toMatchObject({ code: "OTP_EXPIRED" })
  })

  it("refuses an unknown challenge", async () => {
    const { otp } = await sendCode()

    await expect(
      otp.verifyOtp({ challenge_id: "missing", phone: PHONE, code: "123456" })
    ).rejects.toMatchObject({ code: "OTP_CHALLENGE_NOT_FOUND" })
  })

  it("refuses a challenge issued to another number", async () => {
    const { otp, challenge, code } = await sendCode()

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: "+959987654321", code })
    ).rejects.toMatchObject({ code: "OTP_CHALLENGE_PHONE_MISMATCH" })
  })

  it("refuses a code issued for another purpose", async () => {
    const { otp, challenge, code } = await sendCode("guest_order")

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code, purpose: "login" })
    ).rejects.toMatchObject({ code: "OTP_PURPOSE_MISMATCH" })
  })

  it("refuses a superseded code after a resend", async () => {
    const { fake, otp, challenge, code } = await sendCode()
    fake.rows[0].created_at = new Date(Date.now() - 61_000)
    await otp.sendOtp({ phone: PHONE, purpose: "login" })

    await expect(
      otp.verifyOtp({ challenge_id: challenge.id, phone: PHONE, code })
    ).rejects.toMatchObject({ code: "OTP_ALREADY_VERIFIED" })
  })
})
