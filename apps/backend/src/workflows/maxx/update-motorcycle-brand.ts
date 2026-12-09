import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"

export type MotorcycleBrandChanges = {
  name?: string
  name_my?: string | null
  name_en?: string | null
  slug?: string
  sort_order?: number
  is_active?: boolean
}

type Input = { id: string; changes: MotorcycleBrandChanges }

const updateMotorcycleBrandStep = createStep(
  "update-motorcycle-brand",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [current] = await service.listMotorcycleBrands({ id: input.id }, { take: 1 })
    if (!current) throw new MedusaError(MedusaError.Types.NOT_FOUND, "MOTORCYCLE_BRAND_NOT_FOUND")
    const before = {
      name: current.name,
      name_my: current.name_my,
      name_en: current.name_en,
      slug: current.slug,
      sort_order: current.sort_order,
      is_active: current.is_active,
    }
    const updated = await service.updateMotorcycleBrands({ id: input.id, ...input.changes })
    return new StepResponse(updated, { id: input.id, before })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    await service.updateMotorcycleBrands({ id: compensation.id, ...compensation.before })
  }
)

export const updateMotorcycleBrandWorkflow = createWorkflow(
  "update-motorcycle-brand",
  (input: Input) => new WorkflowResponse(updateMotorcycleBrandStep(input))
)
