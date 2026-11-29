/// <reference types="jest" />

import type { Logger } from "@medusajs/framework/types"
import { MockSmsProvider, resolveSmsProvider, TwilioSmsProvider } from "../providers"
import type { SmsMessage } from "../providers/types"

const ENV_KEYS = [
  "OTP_PROVIDER",
  "NODE_ENV",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
  "TWILIO_MESSAGING_SERVICE_SID",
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
  delete process.env.TWILIO_ACCOUNT_SID
  delete process.env.TWILIO_AUTH_TOKEN
  delete process.env.TWILIO_FROM_NUMBER
  delete process.env.TWILIO_MESSAGING_SERVICE_SID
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
    expect(logger.info).toHaveBeenCalledWith(
      "[MOCK OTP] Phone: +959974880709 | OTP: 246810 | Purpose: login | Expires at: 2026-11-27T10:05:00.000Z"
    )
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

  it("builds the Twilio provider when configured", () => {
    process.env.OTP_PROVIDER = "twilio"

    expect(resolveSmsProvider(createLogger())).toBeInstanceOf(TwilioSmsProvider)
  })
})

describe("TwilioSmsProvider", () => {
  beforeEach(() => {
    process.env.OTP_PROVIDER = "twilio"
    process.env.TWILIO_ACCOUNT_SID = "AC_test"
    process.env.TWILIO_AUTH_TOKEN = "token_test"
  })

  it("posts the code to the Messages API with a from number", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    const fetchMock = mockFetch({ sid: "SM123", status: "queued" })

    const result = await new TwilioSmsProvider().send(buildMessage())

    expect(result).toEqual({ provider: "twilio", message_id: "SM123", channel: "sms" })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC_test/Messages.json")
    expect(init.method).toBe("POST")
    expect(init.headers.authorization).toBe(
      `Basic ${Buffer.from("AC_test:token_test").toString("base64")}`
    )
    const body = new URLSearchParams(init.body)
    expect(body.get("To")).toBe("+959974880709")
    expect(body.get("From")).toBe("+15005550006")
    expect(body.get("MessagingServiceSid")).toBeNull()
    expect(body.get("Body")).toContain("246810")
  })

  it("prefers a messaging service over a from number", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    process.env.TWILIO_MESSAGING_SERVICE_SID = "MG_test"
    const fetchMock = mockFetch({ sid: "SM456" })

    await new TwilioSmsProvider().send(buildMessage())

    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body)
    expect(body.get("MessagingServiceSid")).toBe("MG_test")
    expect(body.get("From")).toBeNull()
  })

  it("refuses to send when credentials are missing", async () => {
    delete process.env.TWILIO_AUTH_TOKEN
    const fetchMock = mockFetch({})

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("refuses to send without a sender identity", async () => {
    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "SMS_OTP_NOT_CONFIGURED",
    })
  })

  it("maps a geo-permission block to OTP_COUNTRY_NOT_SUPPORTED", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    mockFetch(
      {
        code: 21408,
        message: "Permission to send an SMS has not been enabled for the region indicated by the To number",
        status: 400,
      },
      400
    )

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_COUNTRY_NOT_SUPPORTED",
      type: "forbidden",
    })
  })

  it("maps an unverified trial recipient to OTP_RECIPIENT_NOT_VERIFIED", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    mockFetch({ code: 21608, message: "The number is unverified", status: 400 }, 400)

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_RECIPIENT_NOT_VERIFIED",
    })
  })

  it("maps an unroutable number to OTP_INVALID_PHONE_NUMBER", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    mockFetch({ code: 21211, message: "Invalid To", status: 400 }, 400)

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_INVALID_PHONE_NUMBER",
    })
  })

  it("maps provider rate limiting to OTP_TOO_MANY_REQUESTS", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    mockFetch({ code: 20429, message: "Too Many Requests", status: 429 }, 429)

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_TOO_MANY_REQUESTS",
    })
  })

  it("reports an unreachable provider as OTP_PROVIDER_UNAVAILABLE", async () => {
    process.env.TWILIO_FROM_NUMBER = "+15005550006"
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("socket hang up")) as unknown as typeof globalThis.fetch

    await expect(new TwilioSmsProvider().send(buildMessage())).rejects.toMatchObject({
      code: "OTP_PROVIDER_UNAVAILABLE",
    })
  })
})
