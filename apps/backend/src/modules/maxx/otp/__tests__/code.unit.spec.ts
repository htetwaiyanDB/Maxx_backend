/// <reference types="jest" />

import { generateOtpCode, hashOtpCode, matchesOtpCode } from "../code"

const SECRET = "unit-test-otp-secret"
const ENV_KEYS = ["OTP_HASH_SECRET", "JWT_SECRET"] as const
let savedEnv: Record<string, string | undefined> = {}

describe("generateOtpCode", () => {
  beforeEach(() => {
    savedEnv = {}
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key]
  })

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = savedEnv[key]
      }
    }
  })

  it("produces a 6-digit numeric code", () => {
    for (let index = 0; index < 25; index += 1) {
      expect(generateOtpCode()).toMatch(/^\d{6}$/)
    }
  })

  it("honours an explicit length", () => {
    expect(generateOtpCode(8)).toMatch(/^\d{8}$/)
  })

  it("rejects an unusable length", () => {
    expect(() => generateOtpCode(2)).toThrow(/4 to 10 digits/)
    expect(() => generateOtpCode(11)).toThrow(/4 to 10 digits/)
  })
})

describe("hashOtpCode", () => {
  it("is deterministic for the same code, phone and purpose", () => {
    const input = { code: "123456", phone_number: "+959123456789", purpose: "login" }

    expect(hashOtpCode(input, SECRET)).toBe(hashOtpCode(input, SECRET))
    expect(hashOtpCode(input, SECRET)).toMatch(/^[a-f0-9]{64}$/)
  })

  it("does not contain the plain code", () => {
    const hash = hashOtpCode({ code: "123456", phone_number: "+959123456789", purpose: "login" }, SECRET)

    expect(hash).not.toContain("123456")
  })

  it("changes with the code, the phone number or the purpose", () => {
    const base = { code: "123456", phone_number: "+959123456789", purpose: "login" }

    expect(hashOtpCode(base, SECRET)).not.toBe(hashOtpCode({ ...base, code: "654321" }, SECRET))
    expect(hashOtpCode(base, SECRET)).not.toBe(
      hashOtpCode({ ...base, phone_number: "+959987654321" }, SECRET)
    )
    expect(hashOtpCode(base, SECRET)).not.toBe(hashOtpCode({ ...base, purpose: "guest_order" }, SECRET))
  })

  it("changes with the secret", () => {
    const input = { code: "123456", phone_number: "+959123456789", purpose: "login" }

    expect(hashOtpCode(input, SECRET)).not.toBe(hashOtpCode(input, "another-secret"))
  })

  it("refuses to hash without any server secret", () => {
    delete process.env.OTP_HASH_SECRET
    delete process.env.JWT_SECRET

    expect(() =>
      hashOtpCode({ code: "123456", phone_number: "+959123456789", purpose: "login" })
    ).toThrow(/OTP_HASH_SECRET/)
  })

  it("falls back to JWT_SECRET when OTP_HASH_SECRET is unset", () => {
    delete process.env.OTP_HASH_SECRET
    process.env.JWT_SECRET = "jwt-fallback"

    expect(() =>
      hashOtpCode({ code: "123456", phone_number: "+959123456789", purpose: "login" })
    ).not.toThrow()
  })
})

describe("matchesOtpCode", () => {
  const input = { code: "123456", phone_number: "+959123456789", purpose: "login" }
  const hash = hashOtpCode(input, SECRET)

  it("accepts the code the hash was built from", () => {
    expect(matchesOtpCode({ ...input, hash, secret: SECRET })).toBe(true)
  })

  it("rejects a wrong code", () => {
    expect(matchesOtpCode({ ...input, code: "000000", hash, secret: SECRET })).toBe(false)
  })

  it("rejects the right code for another phone or purpose", () => {
    expect(matchesOtpCode({ ...input, phone_number: "+959987654321", hash, secret: SECRET })).toBe(false)
    expect(matchesOtpCode({ ...input, purpose: "guest_order", hash, secret: SECRET })).toBe(false)
  })

  it("rejects a malformed stored hash instead of throwing", () => {
    expect(matchesOtpCode({ ...input, hash: "", secret: SECRET })).toBe(false)
    expect(matchesOtpCode({ ...input, hash: "not-hex", secret: SECRET })).toBe(false)
  })
})
