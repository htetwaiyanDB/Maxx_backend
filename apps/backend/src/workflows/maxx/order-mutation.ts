import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MAXX_MODULE } from "../../modules/maxx"

type OrderMutationInput = {
  order_id: string
  staff_id: string
  action: string
  changes: Record<string, unknown>
  reason?: string
}

const mutateMaxxOrderStep = createStep(
  "mutate-maxx-order",
  async (input: OrderMutationInput, { container }) => {
    const service = container.resolve(MAXX_MODULE)
    const orders = await service.listMaxxOrders({ id: input.order_id }, { take: 1 })
    const order = orders[0]
    if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "ORDER_NOT_FOUND")
    const orderRow = order as unknown as Record<string, unknown>
    const before = Object.fromEntries(Object.keys(input.changes).map((key) => [key, orderRow[key]]))
    const after = { ...before, ...input.changes }
    await service.updateMaxxOrders({ id: order.id, ...input.changes })
    try {
      const created = await service.createMaxxAuditEvents({
        entity_type: "maxx_order",
        entity_id: order.id,
        action: input.action,
        actor_id: input.staff_id,
        metadata: { before, after, reason: input.reason ?? null, occurred_at: new Date().toISOString() },
      })
      const auditEvent = Array.isArray(created) ? created[0] : created
      return new StepResponse({ ...order, ...input.changes }, {
        order_id: order.id,
        before,
        audit_event_id: auditEvent?.id,
      })
    } catch (error) {
      await service.updateMaxxOrders({ id: order.id, ...before })
      throw error
    }
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    await service.updateMaxxOrders({ id: compensation.order_id, ...compensation.before })
    if (compensation.audit_event_id) await service.deleteMaxxAuditEvents(compensation.audit_event_id)
  }
)

export const maxxOrderMutationWorkflow = createWorkflow(
  "maxx-order-mutation",
  (input: OrderMutationInput) => new WorkflowResponse(mutateMaxxOrderStep(input))
)

export async function runMaxxOrderMutation(container: MedusaContainer, input: OrderMutationInput) {
  return maxxOrderMutationWorkflow(container).run({ input })
}
