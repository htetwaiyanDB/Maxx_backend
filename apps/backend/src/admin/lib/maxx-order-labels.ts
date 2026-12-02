import type { MaxxStaffAction } from "./maxx-order-types"

/**
 * Wording for the MaxX order screens.
 *
 * The status maps live here rather than in the pages so the list and the detail
 * screen cannot label the same row differently.
 */

export type BadgeColor = "grey" | "green" | "red" | "orange" | "blue" | "purple"

export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  awaiting_customer_confirmation: "Awaiting confirmation",
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  preparing: "Preparing",
  packed: "Packed",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
  returned: "Returned",
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: "Unpaid",
  payment_instructions_sent: "Instructions sent",
  verification_pending: "Checking transfer",
  payment_rejected: "Payment rejected",
  paid: "Paid",
  refund_pending: "Refund pending",
  refunded: "Refunded",
}

export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  unfulfilled: "Unfulfilled",
  ready_for_dispatch: "Ready for dispatch",
  dispatched: "Dispatched",
  in_transit: "In transit",
  arrived_at_gate: "Arrived at gate",
  ready_for_collection: "Ready for collection",
  delivered: "Delivered",
  delivered_collected: "Delivered (collected)",
  failed: "Delivery failed",
  completed: "Completed",
}

export const DELIVERY_PREFERENCE_LABELS: Record<string, string> = {
  direct_delivery: "Direct delivery",
  bus_gate: "Bus gate",
}

export const CANCEL_REASON_LABELS: Record<string, string> = {
  no_stock: "No stock",
  no_payment: "Payment never arrived",
  no_customer_response: "No customer response",
  customer_requested: "Customer asked to cancel",
  other: "Other",
}

export const PAYMENT_DECISION_LABELS: Record<string, string> = {
  approve: "Approve - paid in full",
  reject: "Reject - no payment found",
  partial: "Partial amount received",
  overpaid: "Overpaid",
  disputed: "Disputed transfer",
}

export const REFUND_DECISION_LABELS: Record<string, string> = {
  refunded: "Refund sent",
  refund_failed: "Refund failed",
}

export const BADGE_COLORS: Record<string, BadgeColor> = {
  pending: "orange",
  awaiting_customer_confirmation: "orange",
  awaiting_payment: "orange",
  confirmed: "blue",
  preparing: "blue",
  packed: "blue",
  dispatched: "purple",
  completed: "green",
  cancelled: "red",
  expired: "grey",
  returned: "red",
  unpaid: "orange",
  payment_instructions_sent: "orange",
  verification_pending: "blue",
  payment_rejected: "red",
  paid: "green",
  refund_pending: "blue",
  refunded: "grey",
  unfulfilled: "grey",
  ready_for_dispatch: "orange",
  in_transit: "blue",
  arrived_at_gate: "blue",
  ready_for_collection: "blue",
  delivered: "green",
  delivered_collected: "green",
  failed: "red",
}

export const ACTION_LABELS: Record<MaxxStaffAction, string> = {
  confirm_details: "Confirm delivery details",
  verify_payment: "Verify payment",
  submit_payment_proof: "Record payment proof",
  stage_preparing: "Start preparing",
  stage_packed: "Mark as packed",
  dispatch: "Dispatch",
  update_delivery: "Update delivery",
  resolve_refund: "Resolve refund",
  cancel: "Cancel order",
}

export function toOptions(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ label, value }))
}

/** Audit actions written by the workflows, in the words staff use. */
export const TIMELINE_ACTION_LABELS: Record<string, string> = {
  "order.created": "Order placed",
  "order.confirm_details": "Delivery details confirmed",
  "order.preparing": "Started preparing",
  "order.packed": "Packed",
  "order.dispatched": "Dispatched",
  "order.cancelled": "Cancelled by staff",
  "order.customer_cancelled": "Cancelled by the customer",
  "order.expired": "Expired",
  "order.returned": "Returned",
  "payment.proof_submitted": "Payment proof added",
  "payment.verified": "Payment verified",
  "payment.refund_pending": "Refund requested",
  "payment.refunded": "Refund sent",
  "payment.refund_failed": "Refund failed",
  "delivery.in_transit": "In transit",
  "delivery.arrived_at_gate": "Arrived at the gate",
  "delivery.ready_for_collection": "Ready for collection",
  "delivery.delivered": "Delivered",
  "delivery.delivered_collected": "Delivered (collected)",
  "delivery.failed": "Delivery failed",
  "delivery.completed": "Completed",
}

export function timelineLabel(action: string) {
  return TIMELINE_ACTION_LABELS[action] ?? action.replace(/[._]/g, " ")
}

export function labelFor(labels: Record<string, string>, value: string) {
  return labels[value] ?? value
}

export function badgeColorFor(status: string): BadgeColor {
  return BADGE_COLORS[status] ?? "grey"
}

export function formatAmount(amount: number) {
  return amount.toLocaleString("en-US")
}

export function formatDateTime(value: string | null) {
  if (!value) return "—"
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return "—"
  return parsed.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/**
 * How long ago something happened, in the words the activity feed uses
 * ("3 minutes ago"). The exact timestamp is the tooltip's job, as on the
 * dashboard's own order timeline.
 */
export function formatRelativeTime(value: string | null) {
  if (!value) return "—"
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return "—"

  const elapsedSeconds = Math.round((parsed.getTime() - Date.now()) / 1000)
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
  ]

  for (const [unit, secondsPerUnit] of units) {
    if (Math.abs(elapsedSeconds) >= secondsPerUnit) {
      return formatter.format(Math.round(elapsedSeconds / secondsPerUnit), unit)
    }
  }

  return "less than a minute ago"
}

/** Json columns are typed as objects here; only scalars are worth printing. */
export function textValue(value: unknown): string {
  if (value === null || value === undefined) return ""
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return ""
}


/**
 * Why a button is disabled. Same codes the API answers with where it has one,
 * so a stale screen and a rejected request explain the order the same way.
 */
export const ACTION_BLOCKED_HINTS: Record<string, string> = {
  PAYMENT_REQUIRED_BEFORE_FULFILLMENT: "Verify the payment first.",
  PAYMENT_REQUIRED_BEFORE_DISPATCH: "Verify the payment first.",
  ORDER_MUST_BE_CONFIRMED_BEFORE_PREPARING: "The order has to be confirmed before preparing.",
  ORDER_MUST_BE_PREPARING_BEFORE_PACKING: "Mark the order as preparing first.",
  ORDER_ALREADY_PREPARING: "This order is already being prepared.",
  ORDER_ALREADY_PACKED: "This order is already packed.",
  ORDER_NOT_READY_FOR_DISPATCH: "Pack the order before dispatching it.",
  ORDER_NOT_DISPATCHED: "Dispatch the order before updating the delivery.",
  PAYMENT_ALREADY_VERIFIED: "The payment is already verified.",
  PAYMENT_ALREADY_SETTLED: "A refund is in progress for this order.",
  PAYMENT_INSTRUCTIONS_NOT_SENT: "Confirm the delivery details first: the fee and the payment instructions set the total to match.",
  ORDER_CANCELLED: "The order is cancelled.",
  ORDER_NOT_AWAITING_CONFIRMATION: "The delivery details are already confirmed.",
  REFUND_NOT_PENDING: "No refund is pending for this order.",
  REFUND_REQUIRED_BEFORE_CANCELLATION: "Refund the payment before cancelling.",
  ORDER_CANNOT_BE_CANCELLED: "This order can no longer be cancelled.",
  ORDER_ALREADY_RETURNED: "The order was returned; use the refund screen.",
  ORDER_ALREADY_EXPIRED: "The order expired and its stock was released.",
}

/** Request failures the action routes and the detail route can return. */
const ERROR_MESSAGES: Record<string, string> = {
  ORDER_NOT_FOUND: "This order no longer exists.",
  STAFF_AUTH_REQUIRED: "Sign in again: the dashboard session expired.",
  MAXX_STAFF_PERMISSION_DENIED: "Your admin user needs staff access to this order.",
  ORDER_ID_REQUIRED: "The order id is missing from the address.",
  INVALID_PAYMENT_DECISION: "Pick one of the payment decisions.",
  INVALID_PAYMENT_VERIFICATION: "Enter the received amount and the payment method.",
  PAYMENT_AMOUNT_MISMATCH: "An approval has to match the order total exactly.",
  PAYMENT_EVIDENCE_REQUIRED: "Add at least one proof link.",
  INVALID_CLAIMED_AMOUNT: "The claimed amount has to be more than zero.",
  CUSTOMER_AGREEMENT_REQUIRED: "Tick that the customer agreed and write what was agreed.",
  DELIVERY_DETAILS_REQUIRED: "The delivery details are missing.",
  DIRECT_ADDRESS_REQUIRED: "Street and ward are required for a direct delivery.",
  BUS_GATE_DETAILS_REQUIRED: "Fill in the bus gate, branch and receiver details.",
  INVALID_DELIVERY_FEE: "The delivery fee has to be zero or more.",
  ORDER_NOT_AWAITING_CONFIRMATION: "The delivery details are already confirmed.",
  INVALID_PAYMENT_INSTRUCTIONS_CONFIG: "MAXX_PAYMENT_INSTRUCTIONS is not valid JSON.",
  INVALID_FULFILLMENT_STAGE: "Pick preparing or packed.",
  PAYMENT_REQUIRED_BEFORE_FULFILLMENT: "Verify the payment first.",
  ORDER_MUST_BE_CONFIRMED_BEFORE_PREPARING: "The order has to be confirmed before preparing.",
  ORDER_MUST_BE_PREPARING_BEFORE_PACKING: "Mark the order as preparing first.",
  DISPATCH_DETAILS_REQUIRED: "The dispatch details are missing.",
  PAYMENT_REQUIRED_BEFORE_DISPATCH: "Verify the payment first.",
  ORDER_NOT_READY_FOR_DISPATCH: "Pack the order before dispatching it.",
  BUS_GATE_CONSIGNMENT_DETAILS_REQUIRED: "A bus gate dispatch needs the consignment details.",
  DIRECT_DELIVERY_TRACKING_REQUIRED: "A direct delivery needs the rider and the tracking number.",
  INVALID_DELIVERY_STATUS: "Pick one of the delivery statuses.",
  INVALID_DELIVERY_DETAILS: "The delivery details have to be a JSON object.",
  ORDER_NOT_DISPATCHED: "Dispatch the order before updating the delivery.",
  INVALID_CANCEL_REASON: "Pick one of the cancellation reasons.",
  REFUND_REQUIRED_BEFORE_CANCELLATION: "Refund the payment before cancelling.",
  ORDER_CANNOT_BE_CANCELLED: "This order can no longer be cancelled.",
  INVALID_REFUND_DECISION: "Pick refunded or refund failed.",
  INVALID_REFUND_DETAILS: "Enter the refund amount and the method.",
  REFUND_NOT_PENDING: "No refund is pending for this order.",
  REFUND_AMOUNT_MISMATCH: "The refund has to match the amount the customer asked for.",
  PAYMENT_METHODS_NOT_CONFIGURED: "Set MAXX_PAYMENT_INSTRUCTIONS on the backend to list payment methods.",
}

/** An unmapped code is shown as it is instead of being hidden behind a guess. */
export function describeMaxxError(code: string) {
  return ERROR_MESSAGES[code] ?? code
}
