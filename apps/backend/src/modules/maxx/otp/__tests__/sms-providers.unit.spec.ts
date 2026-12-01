/// <reference types="jest" />

import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Logger } from "@medusajs/framework/types"
import {
  formatOtpConsoleEcho,
  extractSmspohMessageFailure,
  isOtpConsoleEchoEnabled,
  MockSmsProvider,
  needsUnicodeSms,
  otpEchoFilePath,
  readSmspohVerifyConfig,
  renderDelegatedOtpTerminalBlock,
  renderOtpTerminalBlock,
  resolveSmsProvider,
  SMSPOH_DEFAULT_BASE_URL,
  SMSPOH_VERIFY_DEFAULT_BASE_URL,
  SmspohSmsProvider,
  SmspohVerifyOtpProvider,
  toSmspohRecipient,
  writeOtpEchoFile,
} from "../providers"
import type { RemoteOtpRequestInput, SmsMessage } from "../providers/types"

const ENV_KEYS = [
  "OTP_PROVIDER",
  "OTP_CONSOLE_ECHO",
  "OTP_ECHO_FILE",
  "NODE_ENV",
  "SMSPOH_API_KEY",
  "SMSPOH_API_SECRET",
  "SMSPOH_SENDER_ID",
  "SMSPOH_BASE_URL",
  "SMSPOH_BRAND",
  "SMSPOH_VERIFY_BASE_URL",
] as const

const originalFetch = global.fetch
let savedEnv: Record<string, string | undefined> = {}

function createLogger(): Logger {
  const logger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    log: jest.fn(),
  }

  return logger as unknown as Logger
}

function mockFetch(payload: unknown, status = 201) {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  })
  global.fetch = fetchMock as unknown as typeof globalThis.fetch
  return fetchMock
}

function buildMessage(): SmsMessage {
  return {
    to: "+959974880709",
    code: "246810",
    purpose: "login",
    expires_at: new Date("2026-11-27T10:05:00.000Z"),
    expires_in_minutes: 10,
  }
}

beforeEach(() => {
  savedEnv = {}
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key]
  delete process.env.OTP_PROVIDER
  delete process.env.SMSPOH_API_KEY
  delete process.env.SMSPOH_API_SECRET
  delete process.env.SMSPOH_SENDER_ID
  delete process.env.SMSPOH_BASE_URL
  delete process.env.SMSPOH_BRAND
  delete process.env.SMSPOH_VERIFY_BASE_URL
})

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = savedEnv[key]
    }
  }
  global.fetch = originalFetch
})

describe("MockSmsProvider", () => {
  it("logs the code and never calls the network", async () => {
    const fetchMock = mockFetch({})
    const logger = createLogger()

    const result = await new MockSmsProvider(logger).send(buildMessage())

    expect(result).toEqual({ provider: "mock", message_id: null, channel: "sms" })
    expect(fetchMock).not.toHaveBeenCalled()
    const logged = (logger.info as jest.Mock).mock.calls[0][0] as string
    expect(logged).toContain(
      "[MOCK OTP] Phone: +959974880709 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z"
    )
  })
})

describe("otp console echo", () => {
  it("is enabled outside production by default", () => {
    process.env.NODE_ENV = "development"
    delete process.env.OTP_CONSOLE_ECHO

    expect(isOtpConsoleEchoEnabled()).toBe(true)
  })

  it("is always disabled in production", () => {
    process.env.NODE_ENV = "production"
    process.env.OTP_CONSOLE_ECHO = "true"

    expect(isOtpConsoleEchoEnabled()).toBe(false)
  })

  it("can be silenced with OTP_CONSOLE_ECHO=false", () => {
    process.env.NODE_ENV = "development"
    process.env.OTP_CONSOLE_ECHO = "false"

    expect(isOtpConsoleEchoEnabled()).toBe(false)
  })

  it("formats the terminal line that carries the code", () => {
    expect(formatOtpConsoleEcho(buildMessage())).toBe(
      "[OTP] Phone: +959974880709 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z"
    )
  })
})

describe("otp terminal block", () => {
  it("frames the code line so it stands out in a noisy dev log", () => {
    const block = renderOtpTerminalBlock(buildMessage())

    expect(block).toContain(
      "[OTP] Phone: +959974880709 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z"
    )
    const rules = block.split("\n").filter((line) => /^=+$/.test(line))
    expect(rules).toHaveLength(2)
  })

  it("defaults the dev copy to <cwd>/.otp/last-code.txt", () => {
    expect(otpEchoFilePath({})).toMatch(/[\\/]\.otp[\\/]last-code\.txt$/)
  })

  it("honours OTP_ECHO_FILE", () => {
    expect(otpEchoFilePath({ OTP_ECHO_FILE: "tmp/codes.txt" })).toMatch(/tmp[\\/]codes\.txt$/)
  })

  it("mirrors the code to the dev file outside production", () => {
    const dir = mkdtempSync(join(tmpdir(), "otp-echo-"))
    const path = join(dir, "last-code.txt")
    try {
      writeOtpEchoFile(buildMessage(), "[OTP]", { NODE_ENV: "development", OTP_ECHO_FILE: path })

      expect(readFileSync(path, "utf8")).toContain("OTP: 246810")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("writes nothing in production or while running tests", () => {
    const dir = mkdtempSync(join(tmpdir(), "otp-echo-"))
    const prodPath = join(dir, "prod.txt")
    const testPath = join(dir, "test.txt")
    try {
      writeOtpEchoFile(buildMessage(), "[OTP]", { NODE_ENV: "production", OTP_ECHO_FILE: prodPath })
      writeOtpEchoFile(buildMessage(), "[OTP]", { NODE_ENV: "test", OTP_ECHO_FILE: testPath })

      expect(() => readFileSync(prodPath, "utf8")).toThrow()
      expect(() => readFileSync(testPath, "utf8")).toThrow()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("resolveSmsProvider", () => {
  it("defaults to the mock provider", () => {
    expect(resolveSmsProvider(createLogger())).toBeInstanceOf(MockSmsProvider)
  })

  it("refuses the mock provider in production", () => {
    process.env.NODE_ENV = "production"
    process.env.OTP_PROVIDER = "mock"

    expect(() => resolveSmsProvider(createLogger())).toThrow(/not allowed in production/)
  })

  it("rejects an unknown provider name", () => {
    process.env.OTP_PROVIDER = "carrier-pigeon"

    expect(() => resolveSmsProvider(createLogger())).toThrow(/OTP_PROVIDER must be one of/)
  })

  it("builds the SMSPoh provider when configured", () => {
    process.env.OTP_PROVIDER = "smspoh"

    expect(resolveSmsProvider(createLogger())).toBeInstanceOf(SmspohSmsProvider)
  })
})

describe("SmspohSmsProvider", () => {
  beforeEach(() => {
    process.env.OTP_PROVIDER = "smspoh"
    process.env.SMSPOH_API_KEY = "key_test"
    process.env.SMSPOH_API_SECRET = "secret_test"
    process.env.SMSPOH_SENDER_ID = "SMSPohTest"
  })

  it("posts the code to the SMSPoh v3 send endpoint", async () => {
    const fetchMock = mockFetch({
      messages: [{ messageId: "133FF6AC-6EDB-4024-8965-F5DA5FEC7F80", status: "Accepted" }],
    })

    const result = await new SmspohSmsProvider().send(buildMessage())

    expect(result).toEqual({
      provider: "smspoh",
      message_id: "133FF6AC-6EDB-4024-8965-F5DA5FEC7F80",
      channel: "sms",
    })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${SMSPOH_DEFAULT_BASE_URL}/send`)
    expect(SMSPOH_DEFAULT_BASE_URL).toBe("https://v3.smspoh.com/api/rest")
    expect(init.method).toBe("POST")
    expect(init.headers["content-type"]).toBe("application/json")
    expect(init.headers.authorization).toBe(
      `Bearer ${Buffer.from("key_test:secret_test").toString("base64")}`
    )

    const body = JSON.parse(init.body)
    expect(body.to).toBe("959974880709")
    expect(body.from).toBe("SMSPohTest")
    expect(body.clientReference).toBe("maxx-otp-login")
    expect(body.message).toContain("246810")
    expect(body.unicode).toBeUndefined()
  })

  it("sends Myanmar numbers in the 959 form and keeps international E.164", () => {
    expect(toSmspohRecipient("+959974880709")).toBe("959974880709")
    expect(toSmspohRecipient(" 0951234567 ")).toBe("0951234567")
    expect(toSmspohRecipient("+66912345678")).toBe("+66912345678")
  })

  it("flags a non-ASCII body as unicode", () => {
    expect(needsUnicodeSms("MaxX verification code: 246810.")).toBe(false)
    expect(needsUnicodeSms("MaxX အတည်ပြုကုဒ်: 246810")).toBe(true)
  })

  it("accepts a flat messageId response", async () => {
    mockFetch({ messageId: "ABC-123" })

    await expect(new SmspohSmsProvider().send(buildMessage())).resolves.toMatchObject({
      message_id: "ABC-123",
    })
  })

  it("honours SMSPOH_BASE_URL and trims its trailing slash", async () => {
    process.env.SMSPOH_BASE_URL = "https://sandbox.example/api/rest/"
    const fetchMock = mockFetch({ messages: [{ messageId: "x" }] })

    await new SmspohSmsProvider().send(buildMessage())

    expect(fetchMock.mock.calls[0][0]).toBe("https://sandbox.example/api/rest/send")
  })

  it("refuses to send when credentials are missing", async () => {
    delete process.env.SMSPOH_API_SECRET
    const fetchMock = mockFetch({})

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("refuses to send without a sender id", async () => {
    delete process.env.SMSPOH_SENDER_ID
    const fetchMock = mockFetch({})

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })


  it("maps invalid credentials to SMS_OTP_NOT_CONFIGURED", async () => {
    mockFetch(
      {
        name: "Unauthorized",
        message: "Your request was made with invalid credentials.",
        code: 0,
        status: 401,
      },
      401
    )

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
  })

  it("maps an exhausted SMS balance to OTP_PROVIDER_ERROR", async () => {
    mockFetch({ name: "Payment Required", message: "Insufficient balance to send message.", code: 0, status: 402 }, 402)

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_PROVIDER_ERROR",
    })
  })

  it("maps an unusable recipient to OTP_INVALID_PHONE_NUMBER", async () => {
    mockFetch(
      { name: "Unprocessable Entity", message: "The to number is an invalid mobile number.", code: 0, status: 422 },
      422
    )

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_INVALID_PHONE_NUMBER",
      type: "invalid_data",
    })
  })

  it("maps an unusable sender id to SMS_OTP_NOT_CONFIGURED", async () => {
    mockFetch(
      { name: "Unprocessable Entity", message: "The from sender id is not allowed for this account.", code: 0, status: 422 },
      422
    )

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
  })

  it("treats an inline sender rejection inside a 200 response as a failure", async () => {
    // SMSPoh answers an unapproved sender id with HTTP 200 plus a per-message
    // `status: false` entry, so the send must not be reported as delivered.
    mockFetch(
      { messages: [{ status: false, message: "Invalid Sender ID", data: "MaxX" }] },
      200
    )

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
      type: "unexpected_state",
    })
  })

  it("maps an inline recipient rejection to OTP_INVALID_PHONE_NUMBER", async () => {
    mockFetch(
      { messages: [{ status: false, message: "Invalid mobile number", data: "959974880709" }] },
      200
    )

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_INVALID_PHONE_NUMBER",
    })
  })

  it("reads the inline failure reason and subject", () => {
    expect(
      extractSmspohMessageFailure({
        messages: [{ status: false, message: "Invalid Sender ID", data: "MaxX" }],
      })
    ).toBe("Invalid Sender ID (MaxX)")
    expect(extractSmspohMessageFailure({ messages: [{ status: false }] })).toBe(
      "SMSPoh rejected the message"
    )
    expect(extractSmspohMessageFailure({ messages: [{ status: "Accepted", messageId: "x" }] })).toBeNull()
    expect(extractSmspohMessageFailure({ messageId: "x" })).toBeNull()
    expect(extractSmspohMessageFailure(null)).toBeNull()
  })

  it("maps provider rate limiting to OTP_TOO_MANY_REQUESTS", async () => {
    mockFetch({ name: "Too Many Requests", message: "Too many requests.", code: 0, status: 429 }, 429)

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_TOO_MANY_REQUESTS",
    })
  })

  it("reports a provider outage as OTP_PROVIDER_UNAVAILABLE", async () => {
    mockFetch({ name: "Server Error", message: "Service unavailable.", code: 0, status: 500 }, 500)

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_PROVIDER_UNAVAILABLE",
    })
  })

  it("reports an unreachable provider as OTP_PROVIDER_UNAVAILABLE", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("socket hang up")) as unknown as typeof globalThis.fetch

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_PROVIDER_UNAVAILABLE",
    })
  })

  it("falls back to OTP_PROVIDER_ERROR for an unexplained rejection", async () => {
    mockFetch({ name: "Bad Request", message: "Unexpected payload.", code: 0, status: 400 }, 400)

    await expect(new SmspohSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_PROVIDER_ERROR",
    })
  })
})

describe("SmspohVerifyOtpProvider", () => {
  const otpRequest: RemoteOtpRequestInput = {
    to: "+959974880709",
    ttl_seconds: 600,
    code_length: 6,
    max_attempts: 5,
  }

  beforeEach(() => {
    process.env.OTP_PROVIDER = "smspoh-verify"
    process.env.SMSPOH_API_KEY = "key_test"
    process.env.SMSPOH_API_SECRET = "secret_test"
    process.env.SMSPOH_SENDER_ID = "SMSPoh Demo"
    delete process.env.SMSPOH_VERIFY_BASE_URL
  })

  it("is built by resolveSmsProvider", () => {
    expect(resolveSmsProvider(createLogger())).toBeInstanceOf(SmspohVerifyOtpProvider)
  })

  it("requests an OTP with the documented query parameters", async () => {
    const fetchMock = mockFetch(
      {
        channel: "SMS",
        requestId: 5954182,
        to: "+959974880709",
        createdAt: "2026-12-01 15:35:09",
        expireAt: "2026-12-01 15:45:10",
      },
      201
    )

    const result = await new SmspohVerifyOtpProvider().requestOtp(otpRequest)

    expect(result).toEqual({
      provider: "smspoh-verify",
      request_id: "5954182",
      channel: "sms",
      expires_at: "2026-12-01 15:45:10",
    })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url.startsWith(`${SMSPOH_VERIFY_DEFAULT_BASE_URL}/request?`)).toBe(true)
    expect(url).toContain("from=SMSPoh+Demo")
    expect(url).toContain("to=959974880709")
    expect(url).toContain("brand=MaxX")
    expect(url).toContain("ttl=600")
    expect(url).toContain("pinLength=6")
    expect(url).toContain("maxInvalidAttempts=5")
    expect(url).toContain("accessToken=")
    expect(init.method).toBe("POST")
  })

  it("honours SMSPOH_BRAND and SMSPOH_VERIFY_BASE_URL", async () => {
    process.env.SMSPOH_BRAND = "MaxX Myanmar"
    process.env.SMSPOH_VERIFY_BASE_URL = "https://gateway.test/api/otp/"
    const fetchMock = mockFetch({ requestId: 1 }, 201)

    expect(readSmspohVerifyConfig()).toMatchObject({
      brand: "MaxX Myanmar",
      baseUrl: "https://gateway.test/api/otp",
      senderId: "SMSPoh Demo",
    })
    await new SmspohVerifyOtpProvider().requestOtp(otpRequest)

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url.startsWith("https://gateway.test/api/otp/request?")).toBe(true)
    expect(url).toContain("brand=MaxX+Myanmar")
  })

  it("refuses to run without credentials", async () => {
    delete process.env.SMSPOH_API_KEY

    await expect(new SmspohVerifyOtpProvider().requestOtp(otpRequest)).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
  })

  it("maps rejected credentials to SMS_OTP_NOT_CONFIGURED", async () => {
    mockFetch(
      { name: "Unauthorized", message: "Your request was made with invalid credentials.", code: 0, status: 401 },
      401
    )

    await expect(new SmspohVerifyOtpProvider().requestOtp(otpRequest)).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
  })

  it("fails when the gateway accepts the request without a request id", async () => {
    mockFetch({ channel: "SMS", to: "+959974880709" }, 201)

    await expect(new SmspohVerifyOtpProvider().requestOtp(otpRequest)).rejects.toMatchObject({
      code: "OTP_PROVIDER_ERROR",
    })
  })

  it("reports an unreachable gateway as OTP_PROVIDER_UNAVAILABLE", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("timeout")) as unknown as typeof globalThis.fetch

    await expect(new SmspohVerifyOtpProvider().requestOtp(otpRequest)).rejects.toMatchObject({
      code: "OTP_PROVIDER_UNAVAILABLE",
    })
  })

  it("confirms a matching code", async () => {
    const fetchMock = mockFetch({ request_id: 5954182, to: "+959974880709" }, 201)

    await expect(
      new SmspohVerifyOtpProvider().verifyOtp({ request_id: "5954182", code: "269748" })
    ).resolves.toEqual({ verified: true })

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toContain("requestId=5954182")
    expect(url).toContain("code=269748")
  })

  it("returns verified: false for a wrong code so the attempt is counted", async () => {
    mockFetch({ name: "Bad Request", message: "OTP Code is invalid", code: 0, status: 400 }, 400)

    await expect(
      new SmspohVerifyOtpProvider().verifyOtp({ request_id: "5954182", code: "000000" })
    ).resolves.toEqual({ verified: false })
  })

  it("maps a stale request id to OTP_EXPIRED", async () => {
    mockFetch({ name: "Bad Request", message: "OTP Request is invalid", code: 0, status: 400 }, 400)

    await expect(
      new SmspohVerifyOtpProvider().verifyOtp({ request_id: "5954182", code: "000000" })
    ).rejects.toMatchObject({ code: "OTP_EXPIRED" })
  })

  it("maps a gateway outage during verification to OTP_PROVIDER_UNAVAILABLE", async () => {
    mockFetch({ name: "Server Error", message: "Service unavailable.", code: 0, status: 500 }, 500)

    await expect(
      new SmspohVerifyOtpProvider().verifyOtp({ request_id: "5954182", code: "000000" })
    ).rejects.toMatchObject({ code: "OTP_PROVIDER_UNAVAILABLE" })
  })

  it("logs the gateway request id instead of a code", () => {
    const block = renderDelegatedOtpTerminalBlock({
      to: "+959974880709",
      purpose: "login",
      provider: "smspoh-verify",
      request_id: "5954182",
      expires_at: new Date("2026-12-01T15:45:10.000Z"),
    })

    expect(block).toContain("Request: 5954182")
    expect(block).toContain("(code generated by the gateway)")
    expect(block).not.toContain("OTP: ")
  })
})

