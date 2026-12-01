import { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { releaseOrderStockReservations } from "../../lib/inventory-reservations"
import { assertMaxxStatusChanges } from "../../lib/maxx-status"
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
    // Reject unknown states before anything is written: the status columns are
    // plain text, so without this check a typo creates an order that the expiry
    // and release jobs silently skip.
    assertMaxxStatusChanges(input.changes)
    const service = container.resolve(MAXX_MODULE)
    const orders = await service.listMaxxOrders({ id: input.order_id }, { take: 1 })
    const order = orders[0]
    if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "ORDER_NOT_FOUND")
    // Cancellation is terminal for stock, so the reservation deadline is cleared
    // in the same write that changes the status.
    const cancelled = input.changes.order_status === "cancelled"
    const changes = cancelled ? { ...input.changes, reservation_expires_at: null } : input.changes
    const before = Object.fromEntries(
      Object.keys(changes).map((key) => [key, order[key as keyof typeof order]])
    )
    const after = { ...before, ...changes }
    await service.updateMaxxOrders({ id: order.id, ...changes })
    try {
      const created = await service.createMaxxAuditEvents({
        entity_type: "maxx_order",
        entity_id: order.id,
        action: input.action,
        actor_id: input.staff_id,
        metadata: { before, after, reason: input.reason ?? null, occurred_at: new Date().toISOString() },
      })
      const auditEvent = Array.isArray(created) ? created[0] : created
      // Releasing deletes whatever rows the order still owns, so the cancel path
      // and the expiry job cannot double-release the same stock.
      if (cancelled) await releaseOrderStockReservations(container, order.id)
      return new StepResponse({ ...order, ...changes }, {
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
