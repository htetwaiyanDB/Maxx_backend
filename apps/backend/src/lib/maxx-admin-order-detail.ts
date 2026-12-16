import { MAXX_DELIVERY_PREFERENCES } from "../modules/maxx/checkout"
import { readOrderItems, type MaxxOrderItemSnapshot } from "./maxx-customer-view"

/**
 * The staff view of one MaxX order, plus the actions the dashboard may offer.
 *
 * MaxX orders live in the module's own `maxx_order` table, so the built-in order
 * screens cannot open them. Every staff action has a route
 * (`POST /admin/maxx/orders/:id/{confirm-details,verify-payment,...}`), but until
 * this module existed there was no single-order payload to render them on.
 *
 * `buildStaffOrderActions` repeats the guard clauses of those routes so the
 * dashboard disables a button instead of firing a request that answers 409. The
 * codes reuse the API's 409 code wherever the route has one; the few dashboard
 * only codes (an already-started stage, a settled payment) name the state the
 * order is in. The routes stay the authority: a screen left open while a
 * colleague moves the order still gets the 409 it deserves.
 */

type JsonRecord = Record<string, unknown>

/** Reasons accepted by `POST /admin/maxx/orders/:id/cancel`. */
export const MAXX_STAFF_CANCEL_REASONS = [
  "no_stock",
  "no_payment",
  "no_customer_response",
  "customer_requested",
  "other",
] as const

/** Decisions accepted by `POST /admin/maxx/orders/:id/verify-payment`. */
export const MAXX_STAFF_PAYMENT_DECISIONS = ["approve", "reject", "partial", "overpaid", "disputed"] as const

/** Stages accepted by `POST /admin/maxx/orders/:id/fulfillment-stage`. */
export const MAXX_STAFF_FULFILLMENT_STAGES = ["preparing", "packed"] as const

/** Statuses accepted by `POST /admin/maxx/orders/:id/delivery-status`. */
export const MAXX_STAFF_DELIVERY_STATUSES = [
  "in_transit",
  "arrived_at_gate",
  "ready_for_collection",
  "delivered",
  "delivered_collected",
  "failed",
  "completed",
] as const

/** Decisions accepted by `POST /admin/maxx/orders/:id/resolve-refund`. */
export const MAXX_STAFF_REFUND_DECISIONS = ["refunded", "refund_failed"] as const

export type MaxxStaffCancelReason = (typeof MAXX_STAFF_CANCEL_REASONS)[number]
export type MaxxStaffPaymentDecision = (typeof MAXX_STAFF_PAYMENT_DECISIONS)[number]
export type MaxxStaffFulfillmentStage = (typeof MAXX_STAFF_FULFILLMENT_STAGES)[number]
export type MaxxStaffDeliveryStatus = (typeof MAXX_STAFF_DELIVERY_STATUSES)[number]
export type MaxxStaffRefundDecision = (typeof MAXX_STAFF_REFUND_DECISIONS)[number]

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value)
}

export function isMaxxStaffCancelReason(value: unknown): value is MaxxStaffCancelReason {
  return isOneOf(MAXX_STAFF_CANCEL_REASONS, value)
}

export function isMaxxStaffPaymentDecision(value: unknown): value is MaxxStaffPaymentDecision {
  return isOneOf(MAXX_STAFF_PAYMENT_DECISIONS, value)
}

export function isMaxxStaffFulfillmentStage(value: unknown): value is MaxxStaffFulfillmentStage {
  return isOneOf(MAXX_STAFF_FULFILLMENT_STAGES, value)
}

export function isMaxxStaffDeliveryStatus(value: unknown): value is MaxxStaffDeliveryStatus {
  return isOneOf(MAXX_STAFF_DELIVERY_STATUSES, value)
}

export function isMaxxStaffRefundDecision(value: unknown): value is MaxxStaffRefundDecision {
  return isOneOf(MAXX_STAFF_REFUND_DECISIONS, value)
}

/** Every button the order detail screen can render. */
export const MAXX_STAFF_ACTIONS = [
  "confirm_details",
  "verify_payment",
  "submit_payment_proof",
  "stage_preparing",
  "stage_packed",
  "dispatch",
  "update_delivery",
  "resolve_refund",
  "cancel",
] as const

export type MaxxStaffAction = (typeof MAXX_STAFF_ACTIONS)[number]

export type MaxxStaffActionState = { allowed: boolean; reason: string | null }

export type MaxxStaffActionAvailability = Record<MaxxStaffAction, MaxxStaffActionState>

const ALLOWED: MaxxStaffActionState = { allowed: true, reason: null }

function blocked(reason: string): MaxxStaffActionState {
  return { allowed: false, reason }
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** States that end the order; nothing new may be started on them. */
const CANCELLED_ORDER_STATUSES = new Set(["cancelled", "expired"])

/** Once packed or later, the earlier fulfilment stages are in the past. */
const PACKED_OR_LATER = new Set(["packed", "dispatched", "completed"])

/** Delivery states the tracking route accepts an update from. */
const TRACKABLE_DELIVERY_STATUSES = new Set([
  "dispatched",
  "in_transit",
  "arrived_at_gate",
  "ready_for_collection",
  "failed",
])

/** Order states a cancellation may not start from. */
const UNCANCELLABLE_ORDER_STATUSES = new Set(["dispatched", "completed", "cancelled", "returned"])

/**
 * Which of the nine staff actions apply right now, mirroring the guard clauses
 * in `src/api/admin/maxx/orders/[id]/*` one for one.
 *
 * One deliberate addition: a payment cannot be verified while the order is still
 * `unpaid`. `confirm-details` is what adds the delivery fee and therefore the
 * total the approval has to match, and it is also what moves the order out of
 * `pending`; verifying first would compare money against a total that is about
 * to change and leave a paid order whose status never reaches `confirmed`.
 */
export function buildStaffOrderActions(order: JsonRecord): MaxxStaffActionAvailability {
  const orderStatus = asText(order.order_status)
  const paymentStatus = asText(order.payment_status)
  const deliveryStatus = asText(order.delivery_status)
  const paid = paymentStatus === "paid"
  const cancelled = CANCELLED_ORDER_STATUSES.has(orderStatus)

  const confirmDetails =
    orderStatus === "pending" || orderStatus === "awaiting_customer_confirmation"
      ? ALLOWED
      : blocked("ORDER_NOT_AWAITING_CONFIRMATION")

  // Approving twice would overwrite the verification record, and a refund that is
  // already on its way must not be turned back into a fresh payment.
  const verifyPayment = paid
    ? blocked("PAYMENT_ALREADY_VERIFIED")
    : paymentStatus === "refund_pending" || paymentStatus === "refunded"
      ? blocked("PAYMENT_ALREADY_SETTLED")
      : cancelled
        ? blocked("ORDER_CANCELLED")
        : paymentStatus === "unpaid"
          ? blocked("PAYMENT_INSTRUCTIONS_NOT_SENT")
          : ALLOWED

  const stagePreparing = !paid
    ? blocked("PAYMENT_REQUIRED_BEFORE_FULFILLMENT")
    : orderStatus === "preparing"
      ? blocked("ORDER_ALREADY_PREPARING")
      : PACKED_OR_LATER.has(orderStatus)
        ? blocked("ORDER_ALREADY_PACKED")
        : orderStatus === "confirmed"
          ? ALLOWED
          : blocked("ORDER_MUST_BE_CONFIRMED_BEFORE_PREPARING")

  const stagePacked = !paid
    ? blocked("PAYMENT_REQUIRED_BEFORE_FULFILLMENT")
    : PACKED_OR_LATER.has(orderStatus)
      ? blocked("ORDER_ALREADY_PACKED")
      : orderStatus === "preparing"
        ? ALLOWED
        : blocked("ORDER_MUST_BE_PREPARING_BEFORE_PACKING")

  const dispatch = !paid
    ? blocked("PAYMENT_REQUIRED_BEFORE_DISPATCH")
    : deliveryStatus === "ready_for_dispatch"
      ? ALLOWED
      : blocked("ORDER_NOT_READY_FOR_DISPATCH")

  const updateDelivery = TRACKABLE_DELIVERY_STATUSES.has(deliveryStatus)
    ? ALLOWED
    : blocked("ORDER_NOT_DISPATCHED")

  const resolveRefund = paymentStatus === "refund_pending" ? ALLOWED : blocked("REFUND_NOT_PENDING")

  const cancel = paid
    ? blocked("REFUND_REQUIRED_BEFORE_CANCELLATION")
    : orderStatus === "returned"
      ? blocked("ORDER_ALREADY_RETURNED")
      : UNCANCELLABLE_ORDER_STATUSES.has(orderStatus)
        ? blocked("ORDER_CANNOT_BE_CANCELLED")
        : orderStatus === "expired"
          ? blocked("ORDER_ALREADY_EXPIRED")
          : ALLOWED

  return {
    confirm_details: confirmDetails,
    verify_payment: verifyPayment,
    // Recording evidence never moves the payment to paid, so it follows the same
    // rules as verification: a settled or dead order has nothing left to prove.
    submit_payment_proof: verifyPayment,
    stage_preparing: stagePreparing,
    stage_packed: stagePacked,
    dispatch,
    update_delivery: updateDelivery,
    resolve_refund: resolveRefund,
    cancel,
  }
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value !== "string") continue
    const trimmed = value.trim()
    if (trimmed) return trimmed
  }
  return null
}

function asAmount(value: unknown): number {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : 0
}

function asIsoString(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value !== "string" || !value.trim()) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asRecord(value: unknown): JsonRecord | null {
  return isRecord(value) ? value : null
}

export type MaxxStaffOrderDetail = {
  id: string
  display_id: string
  customer_id: string | null
  customer_name: string
  phone_number: string
  assigned_staff_id: string | null
  region: string
  township: string
  delivery_preference: string
  delivery_details: JsonRecord | null
  order_status: string
  payment_status: string
  delivery_status: string
  subtotal_mmk: number
  discount_mmk: number
  delivery_fee_mmk: number
  total_mmk: number
  voucher_code: string | null
  cancelled_reason: string | null
  items: MaxxOrderItemSnapshot[]
  item_count: number
  metadata: JsonRecord | null
  payment_instructions: unknown
  payment_evidence: unknown
  payment_verification: JsonRecord | null
  dispatch_details: JsonRecord | null
  delivery_tracking: JsonRecord | null
  viber_handoff_url: string | null
  created_at: string | null
  updated_at: string | null
  confirmed_at: string | null
  reservation_expires_at: string | null
  allowed_actions: MaxxStaffActionAvailability
}

/**
 * `GET /admin/maxx/orders/:id`: everything the detail screen renders.
 *
 * Staff see the raw JSON columns (payment evidence, dispatch details, tracking)
 * because the screens they replace are phone calls and the shop's own courier
 * paperwork; unlike the customer projections nothing is masked here.
 */
export function toStaffOrderDetail(order: JsonRecord): MaxxStaffOrderDetail {
  const items = readOrderItems(order)

  return {
    id: asText(order.id),
    display_id: asText(order.display_id),
    customer_id: firstText(order.customer_id),
    customer_name: asText(order.customer_name),
    phone_number: asText(order.phone_number),
    assigned_staff_id: firstText(order.assigned_staff_id),
    region: asText(order.region),
    township: asText(order.township),
    delivery_preference: asText(order.delivery_preference),
    delivery_details: asRecord(order.delivery_details),
    order_status: asText(order.order_status),
    payment_status: asText(order.payment_status),
    delivery_status: asText(order.delivery_status),
    subtotal_mmk: asAmount(order.subtotal_mmk),
    discount_mmk: asAmount(order.discount_mmk),
    delivery_fee_mmk: asAmount(order.delivery_fee_mmk),
    total_mmk: asAmount(order.total_mmk),
    voucher_code: firstText(order.voucher_code),
    cancelled_reason: firstText(order.cancelled_reason),
    items,
    item_count: items.reduce((total, item) => total + item.quantity, 0),
    metadata: asRecord(order.metadata),
    payment_instructions: order.payment_instructions ?? null,
    payment_evidence: order.payment_evidence ?? null,
    payment_verification: asRecord(order.payment_verification),
    dispatch_details: asRecord(order.dispatch_details),
    delivery_tracking: asRecord(order.delivery_tracking),
    viber_handoff_url: firstText(order.viber_handoff_url),
    created_at: asIsoString(order.created_at),
    updated_at: asIsoString(order.updated_at),
    confirmed_at: asIsoString(order.confirmed_at),
    reservation_expires_at: asIsoString(order.reservation_expires_at),
    allowed_actions: buildStaffOrderActions(order),
  }
}

export type MaxxStaffTimelineEntry = {
  id: string
  action: string
  actor_id: string | null
  occurred_at: string | null
  reason: string | null
  changes: JsonRecord | null
}

/**
 * The audit trail behind an order, newest first.
 *
 * The customer timeline drops internal actions; staff need every one of them
 * (`payment.verified`, `order.dispatched`, a failed refund), so nothing is
 * filtered. `changes` is the `after` snapshot the mutation wrote, which is what
 * makes a row explain itself without a second query.
 */
export function toStaffTimeline(events: unknown[]): MaxxStaffTimelineEntry[] {
  const entries: Array<{ entry: MaxxStaffTimelineEntry; sortKey: number }> = []

  for (const raw of events) {
    if (!isRecord(raw)) continue
    const action = asText(raw.action)
    if (!action) continue

    const metadata = asRecord(raw.metadata) ?? {}
    const occurredAt = asIsoString(metadata.occurred_at) ?? asIsoString(raw.created_at)
    entries.push({
      entry: {
        id: asText(raw.id),
        action,
        actor_id: firstText(raw.actor_id),
        occurred_at: occurredAt,
        reason: firstText(metadata.reason),
        changes: asRecord(metadata.after),
      },
      // A row written before the audit metadata existed has no timestamp; it goes
      // to the end of the newest-first list instead of disappearing.
      sortKey: occurredAt ? Date.parse(occurredAt) : Number.MIN_SAFE_INTEGER,
    })
  }

  return entries.sort((left, right) => right.sortKey - left.sortKey).map((entry) => entry.entry)
}

export type MaxxStaffPaymentMethod = { id: string; label: string }

/**
 * `MAXX_PAYMENT_INSTRUCTIONS` is the shop's own list of ways to pay, and
 * `verify-payment` requires one of their ids as `payment_method_id`. It is a JSON
 * array whose entries are either strings or objects, so both are read and an
 * entry without an id is dropped rather than offered as a blank option.
 */
export function readStaffPaymentMethods(raw: unknown): {
  methods: MaxxStaffPaymentMethod[]
  error: string | null
} {
  const source = typeof raw === "string" ? raw.trim() : ""
  if (!source) return { methods: [], error: "PAYMENT_METHODS_NOT_CONFIGURED" }

  let parsed: unknown
  try {
    parsed = JSON.parse(source)
  } catch {
    return { methods: [], error: "INVALID_PAYMENT_INSTRUCTIONS_CONFIG" }
  }
  if (!Array.isArray(parsed)) return { methods: [], error: "INVALID_PAYMENT_INSTRUCTIONS_CONFIG" }

  const methods: MaxxStaffPaymentMethod[] = []
  const seen = new Set<string>()
  for (const entry of parsed) {
    const record = asRecord(entry)
    const id = record
      ? firstText(record.id, record.code, record.key, record.method_id, record.name)
      : firstText(entry)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const label = record
      ? (firstText(record.label, record.name, record.title, record.display_name, record.account_name) ?? id)
      : id
    methods.push({ id, label })
  }

  return { methods, error: methods.length ? null : "PAYMENT_METHODS_NOT_CONFIGURED" }
}

/** The option lists the detail screen renders its pickers from. */
export function staffActionOptions() {
  return {
    cancel_reasons: [...MAXX_STAFF_CANCEL_REASONS],
    payment_decisions: [...MAXX_STAFF_PAYMENT_DECISIONS],
    fulfillment_stages: [...MAXX_STAFF_FULFILLMENT_STAGES],
    delivery_statuses: [...MAXX_STAFF_DELIVERY_STATUSES],
    refund_decisions: [...MAXX_STAFF_REFUND_DECISIONS],
    delivery_preferences: [...MAXX_DELIVERY_PREFERENCES],
  }
}

