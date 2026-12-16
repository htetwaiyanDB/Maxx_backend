import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

type Input = { customer_id: string; product_id: string; action: "add" | "remove" }
type Compensation = { action: "none" | "added" | "removed"; id: string | null; customer_id: string; product_id: string }

const updateWishlistStep = createStep(
  "update-wishlist",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [existing] = await service.listWishlistItems(
      { customer_id: input.customer_id, product_id: input.product_id }, { take: 1 }
    )
    if (input.action === "add") {
      if (existing) return new StepResponse(existing, { action: "none", id: null, customer_id: input.customer_id, product_id: input.product_id } as Compensation)
      const created = await service.createWishlistItems({ customer_id: input.customer_id, product_id: input.product_id })
      return new StepResponse(created, { action: "added", id: created.id, customer_id: input.customer_id, product_id: input.product_id } as Compensation)
    }
    if (!existing) return new StepResponse(null, { action: "none", id: null, customer_id: input.customer_id, product_id: input.product_id } as Compensation)
    await service.deleteWishlistItems(existing.id)
    return new StepResponse(null, { action: "removed", id: existing.id, customer_id: input.customer_id, product_id: input.product_id } as Compensation)
  },
  async (compensation, { container }) => {
    if (!compensation || compensation.action === "none") return
    const service = container.resolve(MAXX_MODULE)
    if (compensation.action === "added" && compensation.id) await service.deleteWishlistItems(compensation.id)
    if (compensation.action === "removed") {
      await service.createWishlistItems({ customer_id: compensation.customer_id, product_id: compensation.product_id })
    }
  }
)

export const updateMaxxWishlistWorkflow = createWorkflow(
  "update-maxx-wishlist",
  (input: Input) => new WorkflowResponse(updateWishlistStep(input))
)
