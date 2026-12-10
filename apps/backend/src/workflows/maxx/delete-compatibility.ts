import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

const deleteCompatibilityStep = createStep(
  "delete-compatibility",
  async (id: string, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [record] = await service.listProductCompatibilities({ id }, { take: 1 })
    await service.deleteProductCompatibilities(id)
    return new StepResponse(id, record)
  },
  async (record, { container }) => {
    if (!record) return
    const service = container.resolve(MAXX_MODULE)
    await service.createProductCompatibilities(record)
  }
)

export const deleteMaxxCompatibilityWorkflow = createWorkflow(
  "delete-maxx-compatibility",
  (id: string) => new WorkflowResponse(deleteCompatibilityStep(id))
)
