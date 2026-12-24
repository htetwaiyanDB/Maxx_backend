/// <reference types="jest" />

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { verifyPhoneOtpWorkflow } from "../../../../../../../workflows/maxx/verify-phone-otp"
import { POST } from "../route"

jest.mock("../../../../../../../workflows/maxx/verify-phone-otp", () => ({
  verifyPhoneOtpWorkflow: jest.fn(() => ({
    run: jest.fn().mockResolvedValue({
      result: {
        challenge_id: "otp_1",
        phone_number: "+959123456789",
        purpose: "login",
        verified_at: "2026-12-24T00:00:00.000Z",
        customer_id: "cus_phone_owner",
        token: "test-token",
      },
    }),
  })),
}))

it("never passes an unverified email into phone sign-in", async () => {
  const req = {
    body: {
      challenge_id: "otp_1",
      phone: "+959123456789",
      code: "123456",
      email: "victim@example.com",
    },
    scope: {},
  } as unknown as MedusaRequest
  const res = { json: jest.fn() } as unknown as MedusaResponse

  await POST(req, res)

  const workflow = (verifyPhoneOtpWorkflow as jest.Mock).mock.results[0].value
  expect(workflow.run).toHaveBeenCalledWith({
    input: {
      challenge_id: "otp_1",
      phone: "+959123456789",
      code: "123456",
      purpose: undefined,
      name: null,
    },
  })
  expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ customer_id: "cus_phone_owner" }))
})
