import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { isMaxxAfterSalesCaseType, isMaxxAfterSalesStatus } from "../../lib/maxx-status"
import { MAXX_MODULE } from "../../modules/maxx"

type CreateCaseInput = { data: Record<string, unknown> }
type ResolveCaseInput = {
  case_id: string
  staff_id: string
  status: string
  resolution: Record<string, unknown>
  refund_order_id?: string
  refund_amount_mmk?: number
}

const createCaseStep = createStep(
  "create-case",
  async ({ data }: CreateCaseInput, { container }) => {
    // The case type decides which resolution rules apply, so an unknown value is
    // rejected here rather than stored as free text.
    if (!isMaxxAfterSalesCaseType(data.case_type)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_CASE_TYPE")
    }
    const service = container.resolve(MAXX_MODULE)
    const created = await service.createAfterSalesCases(data)
    const record = Array.isArray(created) ? created[0] : created
    return new StepResponse(record, record?.id)
  },
  async (id, { container }) => {
    if (id) await container.resolve(MAXX_MODULE).deleteAfterSalesCases(id)
  }
)

export const createMaxxAfterSalesCaseWorkflow = createWorkflow(
  "create-maxx-after-sales-case",
  (input: CreateCaseInput) => new WorkflowResponse(createCaseStep(input))
)

const resolveCaseStep = createStep(
  "resolve-case",
  async (input: ResolveCaseInput, { container }) => {
    if (!isMaxxAfterSalesStatus(input.status)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_INVALID_CASE_STATUS")
    }
    const service = container.resolve(MAXX_MODULE)
    const cases = await service.listAfterSalesCases({ id: input.case_id }, { take: 1 })
    const current = cases[0]
    if (!current) throw new MedusaError(MedusaError.Types.NOT_FOUND, "AFTER_SALES_CASE_NOT_FOUND")
    const caseBefore = { status: current.status, resolution: current.resolution }
    let order: any
    let orderBefore: Record<string, unknown> | undefined
    if (input.refund_order_id) {
      const orders = await service.listMaxxOrders({ id: input.refund_order_id }, { take: 1 })
      order = orders[0]
      if (!order) throw new MedusaError(MedusaError.Types.NOT_FOUND, "ORDER_NOT_FOUND")
      orderBefore = { payment_status: order.payment_status, order_status: order.order_status, payment_verification: order.payment_verification }
    }
    const auditIds: string[] = []
    try {
      const updatedCase = await service.updateAfterSalesCases({ id: current.id, status: input.status, resolution: input.resolution })
      if (order) {
        await service.updateMaxxOrders({
          id: order.id,
          payment_status: "refund_pending",
          order_status: "returned",
          payment_verification: {
            ...(order.payment_verification ?? {}),
            refund_requested_amount_mmk: input.refund_amount_mmk,
            refund_reason: input.resolution.note ?? null,
            refund_method: input.resolution.refund_method ?? null,
            refund_reference: input.resolution.refund_reference ?? null,
          },
        })
      }
      const caseAudit = await service.createMaxxAuditEvents({
        entity_type: "maxx_after_sales_case",
        entity_id: current.id,
        action: `after_sales.${input.status}`,
        actor_id: input.staff_id,
        metadata: { before: caseBefore, after: { status: input.status, resolution: input.resolution } },
      })
      const caseAuditRecord = Array.isArray(caseAudit) ? caseAudit[0] : caseAudit
      if (caseAuditRecord?.id) auditIds.push(caseAuditRecord.id)
      if (order) {
        const orderAudit = await service.createMaxxAuditEvents({
          entity_type: "maxx_order",
          entity_id: order.id,
          action: "payment.refund_pending",
          actor_id: input.staff_id,
          metadata: { before: orderBefore, after: { payment_status: "refund_pending", order_status: "returned", amount_mmk: input.refund_amount_mmk } },
        })
        const orderAuditRecord = Array.isArray(orderAudit) ? orderAudit[0] : orderAudit
        if (orderAuditRecord?.id) auditIds.push(orderAuditRecord.id)
      }
      return new StepResponse(updatedCase, { case_id: current.id, case_before: caseBefore, order_id: order?.id, order_before: orderBefore, audit_ids: auditIds })
    } catch (error) {
      await service.updateAfterSalesCases({ id: current.id, ...caseBefore })
      if (order && orderBefore) await service.updateMaxxOrders({ id: order.id, ...orderBefore })
      for (const auditId of auditIds) await service.deleteMaxxAuditEvents(auditId)
      throw error
    }
  },
  async (compensation, { container }) => {
    if (!compensation) return
    const service = container.resolve(MAXX_MODULE)
    await service.updateAfterSalesCases({ id: compensation.case_id, ...compensation.case_before })
    if (compensation.order_id && compensation.order_before) {
      await service.updateMaxxOrders({ id: compensation.order_id, ...compensation.order_before })
    }
    for (const id of compensation.audit_ids ?? []) await service.deleteMaxxAuditEvents(id)
  }
)

export const resolveMaxxAfterSalesCaseWorkflow = createWorkflow(
  "resolve-maxx-after-sales-case",
  (input: ResolveCaseInput) => new WorkflowResponse(resolveCaseStep(input))
)
