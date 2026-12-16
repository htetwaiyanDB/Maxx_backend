import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

type Input = { product_id: string; definition_id: string; value_my: string | null; value_en: string | null; value: Record<string, unknown> | null }
type Compensation = { id: string; created: boolean; before: Record<string, unknown> }

const upsertProductAttributeValueStep = createStep(
  "upsert-product-attribute-value",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [existing] = await service.listProductAttributeValues({ product_id: input.product_id, definition_id: input.definition_id }, { take: 1 })
    if (!existing) {
      const created = await service.createProductAttributeValues(input)
      return new StepResponse(created, { id: created.id, created: true, before: {} } as Compensation)
    }
    const before = { value_my: existing.value_my, value_en: existing.value_en, value: existing.value }
    const updated = await service.updateProductAttributeValues({ id: existing.id, ...input })
    return new StepResponse(updated, { id: existing.id, created: false, before } as Compensation)
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    if (compensation.created) await service.deleteProductAttributeValues(compensation.id)
    else await service.updateProductAttributeValues({ id: compensation.id, ...compensation.before })
  }
)

export const upsertMaxxProductAttributeValueWorkflow = createWorkflow(
  "upsert-maxx-product-attribute-value",
  (input: Input) => new WorkflowResponse(upsertProductAttributeValueStep(input))
)
