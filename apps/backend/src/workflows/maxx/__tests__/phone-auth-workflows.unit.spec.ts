/// <reference types="jest" />

import { issuePhoneCustomerSessionWorkflow } from "../customer-session"
import { mergeGuestCartWorkflow } from "../merge-guest-cart"
import { verifyPhoneOtpWorkflow } from "../verify-phone-otp"

describe("phone auth workflows", () => {
  it("register and compose without a container", () => {
    expect(verifyPhoneOtpWorkflow.getName()).toBe("verify-phone-otp")
    expect(issuePhoneCustomerSessionWorkflow.getName()).toBe("issue-phone-customer-session")
    expect(mergeGuestCartWorkflow.getName()).toBe("merge-guest-cart")
  })

  it("expose a runnable handler", () => {
    expect(typeof verifyPhoneOtpWorkflow.run).toBe("function")
    expect(typeof mergeGuestCartWorkflow.run).toBe("function")
  })
})
