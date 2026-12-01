import { MedusaError } from "@medusajs/framework/utils"

/**
 * Canonical MaxX state values.
 *
 * The status columns are plain text, so these lists are the only definition of
 * what a state may be. Writes are validated through `assertMaxxStatusChanges`
 * before they reach the module, and the same sets are mirrored by check
 * constraints in `Migration20261129120000` (added as `not valid`, so rows that
 * predate the constraint never block a deploy).
 */

export const MAXX_ORDER_STATUSES = [
  "pending",
  "awaiting_customer_confirmation",
  "awaiting_payment",
  "confirmed",
  "preparing",
  "packed",
  "dispatched",
  "completed",
  "cancelled",
  "expired",
  "returned",
] as const

export const MAXX_PAYMENT_STATUSES = [
  "unpaid",
  "payment_instructions_sent",
  "verification_pending",
  "payment_rejected",
  "paid",
  "refund_pending",
  "refunded",
] as const

export const MAXX_DELIVERY_STATUSES = [
  "unfulfilled",
  "ready_for_dispatch",
  "dispatched",
  "in_transit",
  "arrived_at_gate",
  "ready_for_collection",
  "delivered",
  "delivered_collected",
  "failed",
  "completed",
] as const

export const MAXX_AFTER_SALES_STATUSES = ["open", "approved", "rejected"] as const

export const MAXX_AFTER_SALES_CASE_TYPES = [
  "wrong_item",
  "damaged_item",
  "missing_item",
  "undelivered",
  "return_request",
] as const

export type MaxxOrderStatus = (typeof MAXX_ORDER_STATUSES)[number]
export type MaxxPaymentStatus = (typeof MAXX_PAYMENT_STATUSES)[number]
export type MaxxDeliveryStatus = (typeof MAXX_DELIVERY_STATUSES)[number]
export type MaxxAfterSalesStatus = (typeof MAXX_AFTER_SALES_STATUSES)[number]
export type MaxxAfterSalesCaseType = (typeof MAXX_AFTER_SALES_CASE_TYPES)[number]

const orderStatusSet = new Set<string>(MAXX_ORDER_STATUSES)
const paymentStatusSet = new Set<string>(MAXX_PAYMENT_STATUSES)
const deliveryStatusSet = new Set<string>(MAXX_DELIVERY_STATUSES)
const afterSalesStatusSet = new Set<string>(MAXX_AFTER_SALES_STATUSES)
const afterSalesCaseTypeSet = new Set<string>(MAXX_AFTER_SALES_CASE_TYPES)

export function isMaxxOrderStatus(value: unknown): value is MaxxOrderStatus {
  return typeof value === "string" && orderStatusSet.has(value)
}

export function isMaxxPaymentStatus(value: unknown): value is MaxxPaymentStatus {
  return typeof value === "string" && paymentStatusSet.has(value)
}

export function isMaxxDeliveryStatus(value: unknown): value is MaxxDeliveryStatus {
  return typeof value === "string" && deliveryStatusSet.has(value)
}

export function isMaxxAfterSalesStatus(value: unknown): value is MaxxAfterSalesStatus {
  return typeof value === "string" && afterSalesStatusSet.has(value)
}

export function isMaxxAfterSalesCaseType(value: unknown): value is MaxxAfterSalesCaseType {
  return typeof value === "string" && afterSalesCaseTypeSet.has(value)
}

/**
 * Rejects an update payload that would write an unknown state. Called inside
 * the order mutation step, i.e. for every staff and customer write, so a typo
 * fails with a clear code instead of creating an order no job understands.
 */
export function assertMaxxStatusChanges(changes: Record<string, unknown>): void {
  const checks: Array<[string, (value: unknown) => boolean]> = [
    ["order_status", isMaxxOrderStatus],
    ["payment_status", isMaxxPaymentStatus],
    ["delivery_status", isMaxxDeliveryStatus],
  ]

  for (const [field, isValid] of checks) {
    const value = changes[field]
    if (value === undefined) continue
    if (!isValid(value)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `MAXX_INVALID_${field.toUpperCase()}`)
    }
  }
}
