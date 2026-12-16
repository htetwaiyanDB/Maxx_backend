import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

type Input = { key: string; content_my: Record<string, unknown>; content_en: Record<string, unknown>; is_published: boolean }
type Compensation = { id: string; created: boolean; before: Record<string, unknown> }

const upsertSiteContentStep = createStep(
  "upsert-site-content",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const [existing] = await service.listSiteContents({ key: input.key }, { take: 1 })
    if (!existing) {
      const created = await service.createSiteContents(input)
      return new StepResponse(created, { id: created.id, created: true, before: {} } as Compensation)
    }
    const before = { content_my: existing.content_my, content_en: existing.content_en, is_published: existing.is_published }
    const updated = await service.updateSiteContents({ id: existing.id, ...input })
    return new StepResponse(updated, { id: existing.id, created: false, before } as Compensation)
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    if (compensation.created) await service.deleteSiteContents(compensation.id)
    else await service.updateSiteContents({ id: compensation.id, ...compensation.before })
  }
)

export const upsertMaxxSiteContentWorkflow = createWorkflow(
  "upsert-maxx-site-content",
  (input: Input) => new WorkflowResponse(upsertSiteContentStep(input))
)
