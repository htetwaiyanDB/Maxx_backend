import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../modules/maxx"

export type MerchandisingKind = "voucher" | "tier" | "attribute" | "transport"
type Input = { kind: MerchandisingKind; id?: string; data: Record<string, unknown> }

const methods = {
  voucher: { list: "listVouchers", create: "createVouchers", update: "updateVouchers", remove: "deleteVouchers" },
  tier: { list: "listQuantityPriceTiers", create: "createQuantityPriceTiers", update: "updateQuantityPriceTiers", remove: "deleteQuantityPriceTiers" },
  attribute: { list: "listProductAttributeDefinitions", create: "createProductAttributeDefinitions", update: "updateProductAttributeDefinitions", remove: "deleteProductAttributeDefinitions" },
  transport: { list: "listTransportGates", create: "createTransportGates", update: "updateTransportGates", remove: "deleteTransportGates" },
} as const

const manageMerchandisingStep = createStep(
  "manage-merchandising",
  async (input: Input, { container }) => {
    const service = container.resolve(MAXX_MODULE) as unknown as Record<string, (...args: any[]) => Promise<any>>
    const method = methods[input.kind]
    if (!input.id) {
      const created = await service[method.create](input.data)
      const record = Array.isArray(created) ? created[0] : created
      return new StepResponse(record, { kind: input.kind, id: record.id, created: true, previous: {} })
    }
    const [before] = await service[method.list]({ id: input.id }, { take: 1 })
    if (!before) throw new MedusaError(MedusaError.Types.NOT_FOUND, "MERCHANDISING_RECORD_NOT_FOUND")
    const previous = Object.fromEntries(Object.keys(input.data).map((key) => [key, before[key]]))
    const updated = await service[method.update]({ id: input.id, ...input.data })
    return new StepResponse(updated, { kind: input.kind, id: input.id, created: false, previous })
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE) as unknown as Record<string, (...args: any[]) => Promise<any>>
    const method = methods[compensation.kind as MerchandisingKind]
    if (compensation.created) await service[method.remove](compensation.id)
    else await service[method.update]({ id: compensation.id, ...compensation.previous })
  }
)

export const manageMaxxMerchandisingWorkflow = createWorkflow(
  "manage-maxx-merchandising",
  (input: Input) => new WorkflowResponse(manageMerchandisingStep(input))
)
