/// <reference types="jest" />

import { issuePhoneCustomerSessionWorkflow } from "../customer-session"
import { canTransferGuestCart, mergeGuestCartWorkflow } from "../merge-guest-cart"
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

describe("guest cart transfer ownership", () => {
  it("rejects a cart belonging to another registered customer", () => {
    expect(canTransferGuestCart({ customer_id: "cus_victim", customer: { has_account: true } }, "cus_attacker")).toBe(false)
  })

  it("accepts an unowned or guest customer cart", () => {
    expect(canTransferGuestCart({ customer_id: null }, "cus_current")).toBe(true)
    expect(canTransferGuestCart({ customer_id: "cus_guest", customer: { has_account: false } }, "cus_current")).toBe(true)
  })

  it("skips completed and already owned carts", () => {
    expect(canTransferGuestCart({ customer_id: null, completed_at: new Date() }, "cus_current")).toBe(false)
    expect(canTransferGuestCart({ customer_id: "cus_current", customer: { has_account: true } }, "cus_current")).toBe(false)
  })
})
