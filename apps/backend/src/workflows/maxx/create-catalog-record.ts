import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

type CatalogKind = "brand" | "model" | "compatibility"
type CatalogInput = { kind: CatalogKind; data: Record<string, unknown> }

const methods: Record<CatalogKind, { create: string; remove: string }> = {
  brand: { create: "createMotorcycleBrands", remove: "deleteMotorcycleBrands" },
  model: { create: "createMotorcycleModels", remove: "deleteMotorcycleModels" },
  compatibility: { create: "createProductCompatibilities", remove: "deleteProductCompatibilities" },
}

const createCatalogRecordStep = createStep(
  "create-catalog-record",
  async (input: CatalogInput, { container }) => {
    const service = container.resolve(MAXX_MODULE) as Record<string, any>
    const created = await service[methods[input.kind].create](input.data)
    const record = Array.isArray(created) ? created[0] : created
    return new StepResponse(record, { kind: input.kind, id: record.id })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE) as Record<string, any>
    await service[methods[compensation.kind as CatalogKind].remove](compensation.id)
  }
)

export const createMaxxCatalogRecordWorkflow = createWorkflow(
  "create-maxx-catalog-record",
  (input: CatalogInput) => new WorkflowResponse(createCatalogRecordStep(input))
)
