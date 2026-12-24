import { createStep, createWorkflow, StepResponse, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { transferCartCustomerWorkflow } from "@medusajs/medusa/core-flows"

export type MergeGuestCartInput = {
  cart_id: string
  customer_id: string
}

type GuestCart = {
  cart_id: string
  email: string | null
  transferable: boolean
}

type CartForTransfer = {
  customer_id?: string | null
  completed_at?: unknown
  customer?: { has_account?: boolean | null } | null
}

export function canTransferGuestCart(cart: CartForTransfer | undefined, customerId: string): boolean {
  return Boolean(cart) && !cart?.completed_at && cart?.customer_id !== customerId &&
    (!cart?.customer_id || cart.customer?.has_account === false)
}

const loadGuestCartStep = createStep(
  "load-guest-cart",
  async (input: MergeGuestCartInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      fields: ["id", "email", "customer_id", "completed_at", "customer.has_account"],
      filters: { id: input.cart_id },
    })
    const cart = data[0]

    return new StepResponse<GuestCart>({
      cart_id: cart?.id ?? input.cart_id,
      email: cart?.email ?? null,
      transferable: canTransferGuestCart(cart, input.customer_id),
    })
  }
)

type PreserveEmailInput = {
  cart_id: string
  transferable: boolean
  guest_email: string | null
}

/**
 * The transfer workflow copies the customer's email onto the cart. A
 * phone-only customer has no email, so a guest email typed before sign-in must
 * survive the merge instead of being wiped.
 */
const preserveGuestCartEmailStep = createStep(
  "preserve-guest-cart-email",
  async (input: PreserveEmailInput, { container }) => {
    if (!input.transferable || !input.guest_email) {
      return new StepResponse({ email_restored: false })
    }

    const cartService = container.resolve(Modules.CART)
    const carts = await cartService.listCarts({ id: input.cart_id }, { select: ["id", "email"], take: 1 })
    if (carts[0]?.email) {
      return new StepResponse({ email_restored: false })
    }

    await cartService.updateCarts([{ id: input.cart_id, email: input.guest_email }])
    return new StepResponse({ email_restored: true })
  }
)

/**
 * Hands a guest cart to the customer who just signed in with SMS. A missing,
 * completed or already-owned cart is skipped rather than failing the sign-in;
 * `transferred` tells the caller whether ownership actually moved.
 */
export const mergeGuestCartWorkflow = createWorkflow(
  "merge-guest-cart",
  (input: MergeGuestCartInput) => {
    const guestCart = loadGuestCartStep(input)

    when("transfer-guest-cart", { transferable: guestCart.transferable }, ({ transferable }) => transferable).then(() => {
      transferCartCustomerWorkflow.runAsStep({
        input: { id: guestCart.cart_id, customer_id: input.customer_id },
      })
    })

    const restored = preserveGuestCartEmailStep({
      cart_id: guestCart.cart_id,
      transferable: guestCart.transferable,
      guest_email: guestCart.email,
    })

    return new WorkflowResponse({
      cart_id: guestCart.cart_id,
      transferred: guestCart.transferable,
      email_restored: restored.email_restored,
    })
  }
)
