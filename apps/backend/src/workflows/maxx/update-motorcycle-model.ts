import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"
import type { MotorcycleModelChanges } from "../../api/admin/maxx/motorcycle-models/validation"

type Input = { id: string; changes: MotorcycleModelChanges }

const updateMotorcycleModelStep = createStep(
  "update-motorcycle-model",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [current] = await service.listMotorcycleModels({ id: input.id }, { take: 1 })
    if (!current) throw new MedusaError(MedusaError.Types.NOT_FOUND, "MOTORCYCLE_MODEL_NOT_FOUND")
    const before = {
      brand_id: current.brand_id,
      name: current.name,
      name_my: current.name_my,
      name_en: current.name_en,
      model_year: current.model_year,
      trim: current.trim,
      variant: current.variant,
      is_active: current.is_active,
    }
    const updated = await service.updateMotorcycleModels({ id: input.id, ...input.changes })
    return new StepResponse(updated, { id: input.id, before })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    await service.updateMotorcycleModels({ id: compensation.id, ...compensation.before })
  }
)

export const updateMotorcycleModelWorkflow = createWorkflow(
  "update-motorcycle-model",
  (input: Input) => new WorkflowResponse(updateMotorcycleModelStep(input))
)
