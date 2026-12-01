import { isActiveMaxxOrderStatus, MAXX_CURRENCY_CODE, toPublicOrder } from "../modules/maxx/checkout"

/**
 * Customer-facing projections of MaxX data.
 *
 * Three audiences read the same rows, so the shape of each answer is defined
 * here instead of in the routes:
 *
 * - a signed-in owner (`toCustomerOrderDetail`) sees everything on the order,
 *   including the full phone number and the shipping address;
 * - the order list (`toOrderSummary`) is a trimmed card;
 * - the public tracking form (`toTrackedOrder`) is keyed by order number plus
 *   phone number, so it never returns the customer name, the full phone number,
 *   the street/ward or the receiver's phone.
 *
 * The audit trail is projected into the twelve customer-facing stages of
 * requirement F2 (`buildCustomerTimeline`); internal steps such as a failed
 * refund attempt stay out of it.
 */

type JsonRecord = Record<string, unknown>

/** How many order lines a list card shows before the UI links to the detail. */
export const MAXX_ORDER_PREVIEW_ITEM_LIMIT = 3

/** How many audit rows a detail or tracking answer resolves into a timeline. */
export const MAXX_TIMELINE_EVENT_LIMIT = 200

const TIMELINE_NOTE_MAX_LENGTH = 120
const PHONE_MASK_VISIBLE_PREFIX = 3
const PHONE_MASK_VISIBLE_SUFFIX = 3
const PHONE_LOOKUP_PATTERN = /^\+?\d{7,15}$/

export const MAXX_TIMELINE_STAGES = [
  "order_received",
  "waiting_for_confirmation",
  "waiting_for_payment",
  "payment_checking",
  "payment_confirmed",
  "preparing",
  "ready_for_dispatch",
  "handed_to_transport",
  "arrived_ready_to_collect",
  "delivered",
  "completed",
  "cancelled",
] as const

export type MaxxTimelineStage = (typeof MAXX_TIMELINE_STAGES)[number]

export type MaxxOrderItemSnapshot = {
  product_id: string | null
  variant_id: string | null
  title: string
  variant_title: string | null
  thumbnail: string | null
  quantity: number
  unit_price_mmk: number
  line_total_mmk: number
}

export type MaxxTimelineEvent = {
  stage: MaxxTimelineStage
  action: string
  occurred_at: string | null
  note: string | null
}

export const MAXX_DISPATCH_RECEIPT_KEY = "consignment_receipt_image_url"

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : ""
}

/** First non-empty trimmed string among the candidates, else null. */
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

function asOptionalInteger(value: unknown): number | null {
  if (typeof value === "number") return Number.isInteger(value) ? value : null
  if (typeof value === "string" && value.trim() && Number.isInteger(Number(value))) return Number(value)
  return null
}

function asIsoString(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value !== "string" || !value.trim()) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/**
 * `items_snapshot` is a jsonb column holding the array written by
 * `buildCheckoutItems`, but the generated DTO types every jsonb field as an
 * object, so the array is read defensively instead of trusting the type.
 */
export function readOrderItems(order: JsonRecord): MaxxOrderItemSnapshot[] {
  const snapshot = order.items_snapshot ?? order.items
  const rows = Array.isArray(snapshot) ? snapshot : []

  return rows.filter(isRecord).map((row) => ({
    product_id: firstText(row.product_id),
    variant_id: firstText(row.variant_id),
    title: firstText(row.title, row.product_title) ?? "",
    variant_title: firstText(row.variant_title),
    thumbnail: firstText(row.thumbnail),
    quantity: asAmount(row.quantity),
    unit_price_mmk: asAmount(row.unit_price_mmk),
    line_total_mmk: asAmount(row.line_total_mmk),
  }))
}

export function countOrderItems(items: MaxxOrderItemSnapshot[]): number {
  return items.reduce((total, item) => total + item.quantity, 0)
}

/**
 * `+95 9 748 807 09` renders as `+95******709`: enough for the customer to
 * recognise their own number on the public tracking page, not enough to reuse.
 */
export function maskPhoneNumber(phone: unknown): string | null {
  const trimmed = typeof phone === "string" ? phone.trim() : ""
  if (!trimmed) return null

  const visible = PHONE_MASK_VISIBLE_PREFIX + PHONE_MASK_VISIBLE_SUFFIX
  if (trimmed.length <= visible) return "*".repeat(trimmed.length)

  const hiddenLength = trimmed.length - visible
  return [
    trimmed.slice(0, PHONE_MASK_VISIBLE_PREFIX),
    "*".repeat(Math.max(hiddenLength, PHONE_MASK_VISIBLE_SUFFIX)),
    trimmed.slice(trimmed.length - PHONE_MASK_VISIBLE_SUFFIX),
  ].join("")
}

/**
 * Orders store the E.164 form produced by `MaxxModuleService.normalizePhone`,
 * but the tracking form is typed by hand, so `09 748 807 09`, `0974880709`,
 * `+95974880709` and `95974880709` all have to reach the same row. Each variant
 * is a rendering of the same number, so an extra candidate can never match a
 * different customer's order.
 */
export function buildPhoneLookupCandidates(raw: unknown): string[] {
  if (typeof raw !== "string") return []

  const trimmed = raw.trim()
  const digits = trimmed.replace(/\D/g, "")
  if (!digits) return []

  const national = digits.replace(/^95(?=9\d{7,9}$)/, "").replace(/^0/, "")
  const candidates = [
    trimmed,
    digits,
    `+${digits}`,
    national,
    `0${national}`,
    `+95${national}`,
    `95${national}`,
  ]

  // `+0…` is not a number: it only appears when a national form is prefixed.
  return [...new Set(candidates)].filter(
    (value) => !/^\+0/.test(value) && PHONE_LOOKUP_PATTERN.test(value)
  )
}

/**
 * Audit actions written by `runMaxxOrderMutation` and the create-order workflow,
 * mapped onto the stage they move the customer-visible timeline to.
 */
const ACTION_STAGES: Record<string, MaxxTimelineStage> = {
  "order.created": "order_received",
  "order.confirm_details": "waiting_for_payment",
  "payment.proof_submitted": "payment_checking",
  "order.preparing": "preparing",
  "order.packed": "ready_for_dispatch",
  "order.dispatched": "handed_to_transport",
  "delivery.in_transit": "handed_to_transport",
  "delivery.arrived_at_gate": "arrived_ready_to_collect",
  "delivery.ready_for_collection": "arrived_ready_to_collect",
  "delivery.delivered": "delivered",
  "delivery.delivered_collected": "delivered",
  "delivery.completed": "completed",
  "order.cancelled": "cancelled",
  "order.customer_cancelled": "cancelled",
  "order.expired": "cancelled",
  "order.returned": "cancelled",
  "payment.refunded": "cancelled",
}

/** Cancellation states carry the reason the customer is shown. */
const NOTE_ACTIONS = new Set(["order.cancelled", "order.customer_cancelled", "order.expired"])

/**
 * `payment.verified` is one action with four outcomes: only an approval moves the
 * timeline on, a rejection sends the customer back to paying, and a partial or
 * disputed transfer keeps the payment in checking.
 */
function resolveTimelineStage(action: string, after: JsonRecord): MaxxTimelineStage | null {
  if (action === "payment.verified") {
    if (after.payment_status === "paid") return "payment_confirmed"
    if (after.payment_status === "payment_rejected") return "waiting_for_payment"
    return "payment_checking"
  }

  return ACTION_STAGES[action] ?? null
}

function resolveTimelineNote(action: string, metadata: JsonRecord): string | null {
  if (!NOTE_ACTIONS.has(action)) return null
  const note = firstText(metadata.reason)
  if (!note) return null
  return note.length > TIMELINE_NOTE_MAX_LENGTH ? `${note.slice(0, TIMELINE_NOTE_MAX_LENGTH)}…` : note
}

/**
 * Staff-facing audit rows become customer-facing stages. Actions the customer
 * has no stage for (a failed refund attempt, an inventory release) are dropped
 * rather than shown as jargon, and rows missing a timestamp are kept at the end
 * instead of disappearing.
 */
export function buildCustomerTimeline(events: unknown[]): MaxxTimelineEvent[] {
  const entries: Array<{ event: MaxxTimelineEvent; sortKey: number }> = []

  for (const raw of events) {
    if (!isRecord(raw)) continue

    const action = asText(raw.action)
    if (!action) continue

    const metadata = isRecord(raw.metadata) ? raw.metadata : {}
    const after = isRecord(metadata.after) ? metadata.after : {}
    const stage = resolveTimelineStage(action, after)
    if (!stage) continue

    const occurredAt = asIsoString(metadata.occurred_at) ?? asIsoString(raw.created_at)
    entries.push({
      event: { stage, action, occurred_at: occurredAt, note: resolveTimelineNote(action, metadata) },
      sortKey: occurredAt ? Date.parse(occurredAt) : Number.MAX_SAFE_INTEGER,
    })
  }

  return entries.sort((left, right) => left.sortKey - right.sortKey).map((entry) => entry.event)
}

/**
 * Where the order is going, without the parts the shop has not been given yet
 * (street/ward are collected on Viber, so they are often absent).
 */
export function toShippingAddress(order: JsonRecord) {
  const details = isRecord(order.delivery_details) ? order.delivery_details : {}

  return {
    region: asText(order.region),
    township: asText(order.township),
    delivery_preference: asText(order.delivery_preference),
    street: firstText(details.street, details.address_line),
    ward: firstText(details.ward, details.quarter),
    bus_gate_name: firstText(details.bus_gate_name),
    gate_branch: firstText(details.gate_branch),
    receiver_name: firstText(details.receiver_name),
    transport_company_id: firstText(details.transport_company_id),
  }
}

/**
 * Bus-gate consignment (or rider) details written by the admin dispatch route.
 * `dispatched_by_staff_id` and the receiver's phone number are dropped: the
 * tracking page is public.
 */
export function toDispatchDetails(order: JsonRecord) {
  const details = isRecord(order.dispatch_details) ? order.dispatch_details : {}
  if (!Object.keys(details).length) return null

  return {
    transport_company: firstText(details.transport_company, details.transport_company_id),
    bus_gate: firstText(details.bus_gate, details.bus_gate_name),
    gate_branch: firstText(details.gate_branch),
    waybill_number: firstText(
      details.waybill_number,
      details.consignment_reference,
      details.tracking_reference
    ),
    [MAXX_DISPATCH_RECEIPT_KEY]: firstText(details[MAXX_DISPATCH_RECEIPT_KEY]),
    receiver_name: firstText(details.receiver_name),
    courier_or_rider_name: firstText(details.courier_or_rider_name),
    dispatched_at: asIsoString(details.dispatched_at),
  }
}

/**
 * Store-contract aliases. The columns keep their `*_status` names (the checkout
 * payload the storefront already renders uses them), but order history, tracking
 * and the detail screen talk about `status` and the `fulfillment_stage`, which is
 * `delivery_status` — `preparing`/`packed` also move `order_status`, so both are
 * needed together to place an order on the timeline.
 */
function toStatusAliases(order: JsonRecord) {
  return {
    status: asText(order.order_status),
    fulfillment_stage: asText(order.delivery_status),
  }
}

/**
 * One row of the My Orders list. Deliberately free of address, payment evidence
 * and dispatch details, which the detail route returns once the owner asks for
 * a single order.
 */
export function toOrderSummary(order: JsonRecord) {
  const items = readOrderItems(order)

  return {
    id: asText(order.id),
    display_id: asText(order.display_id),
    order_status: asText(order.order_status),
    ...toStatusAliases(order),
    payment_status: asText(order.payment_status),
    delivery_status: asText(order.delivery_status),
    is_open: isActiveMaxxOrderStatus(order.order_status),
    currency_code: MAXX_CURRENCY_CODE,
    total_mmk: asAmount(order.total_mmk),
    total_amount: asAmount(order.total_mmk),
    item_count: countOrderItems(items),
    items_preview: items.slice(0, MAXX_ORDER_PREVIEW_ITEM_LIMIT),
    created_at: asIsoString(order.created_at),
    updated_at: asIsoString(order.updated_at),
  }
}

/**
 * `GET /store/maxx/orders/:id`: the checkout payload (`toPublicOrder`, which the
 * confirmation and cancel routes already return) plus the fields the order
 * detail screen needs.
 */
export function toCustomerOrderDetail(order: JsonRecord, auditEvents: unknown[] = []) {
  return {
    ...toPublicOrder(order),
    ...toStatusAliases(order),
    currency_code: MAXX_CURRENCY_CODE,
    subtotal: asAmount(order.subtotal_mmk),
    shipping_fee: asAmount(order.delivery_fee_mmk),
    discount_amount: asAmount(order.discount_mmk),
    total_amount: asAmount(order.total_mmk),
    item_count: countOrderItems(readOrderItems(order)),
    masked_phone: maskPhoneNumber(order.phone_number),
    shipping_address: toShippingAddress(order),
    dispatch_details: toDispatchDetails(order),
    timeline: buildCustomerTimeline(auditEvents),
  }
}


/**
 * `POST /store/maxx/orders/track`: the order number and phone number are the
 * only credentials, so the answer is limited to what a stranger holding the
 * receipt could already see on the parcel.
 */
export function toTrackedOrder(order: JsonRecord, auditEvents: unknown[] = []) {
  const items = readOrderItems(order)

  return {
    display_id: asText(order.display_id),
    order_status: asText(order.order_status),
    ...toStatusAliases(order),
    payment_status: asText(order.payment_status),
    delivery_status: asText(order.delivery_status),
    masked_phone: maskPhoneNumber(order.phone_number),
    destination_region: asText(order.region),
    destination_township: asText(order.township),
    currency_code: MAXX_CURRENCY_CODE,
    total_mmk: asAmount(order.total_mmk),
    total_amount: asAmount(order.total_mmk),
    item_count: countOrderItems(items),
    items_preview: items.slice(0, MAXX_ORDER_PREVIEW_ITEM_LIMIT),
    dispatch_details: toDispatchDetails(order),
    timeline: buildCustomerTimeline(auditEvents),
    created_at: asIsoString(order.created_at),
    updated_at: asIsoString(order.updated_at),
  }
}

export type MaxxMotorcycleModelSource = {
  id?: unknown
  brand_id?: unknown
  name?: unknown
  name_my?: unknown
  name_en?: unknown
  model_year?: unknown
  trim?: unknown
  variant?: unknown
  metadata?: unknown
  is_active?: unknown
}

export type MaxxMotorcycleBrandSource = {
  id?: unknown
  name?: unknown
  name_my?: unknown
  name_en?: unknown
  slug?: unknown
}

/**
 * `Honda` + `Wave 125` + 2020 becomes `honda-wave-125-2020`. Only used as a
 * readable identifier (the storefront links by id); a Burmese-only name slugifies
 * to an empty string, which falls back to the model id instead of producing a
 * dangling dash.
 */
export function slugifyMaxxValue(value: unknown): string {
  if (typeof value !== "string") return ""

  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/**
 * A row of the brand -> model -> year picker (B4). `year_from`/`year_to` and
 * `engine_cc` are optional extras staff can add through the model's metadata, so
 * a model with only `model_year` still answers both ends of the range.
 */
export function toMotorcycleModelView(
  model: MaxxMotorcycleModelSource,
  brand?: MaxxMotorcycleBrandSource
) {
  const metadata = isRecord(model.metadata) ? model.metadata : {}
  const modelYear = asOptionalInteger(model.model_year)
  const yearFrom = asOptionalInteger(metadata.year_from) ?? modelYear
  const yearTo = asOptionalInteger(metadata.year_to) ?? modelYear
  const name = asText(model.name)
  const metadataSlug = firstText(metadata.slug)
  const slugParts = [
    firstText(brand?.slug),
    slugifyMaxxValue(name) || slugifyMaxxValue(model.id) || null,
    yearFrom ? String(yearFrom) : null,
  ].filter(Boolean)

  return {
    id: asText(model.id),
    brand_id: asText(model.brand_id),
    brand_name: firstText(brand?.name, brand?.name_en, brand?.name_my),
    brand_slug: firstText(brand?.slug),
    name,
    name_my: firstText(model.name_my),
    name_en: firstText(model.name_en),
    slug: metadataSlug ?? (slugParts.length ? slugParts.join("-") : null),
    model_year: modelYear,
    year_from: yearFrom,
    year_to: yearTo,
    engine_cc: asOptionalInteger(metadata.engine_cc),
    trim: firstText(model.trim),
    variant: firstText(model.variant),
    is_active: model.is_active !== false,
  }
}

/** Case-insensitive match across both scripts and the brand name. */
export function motorcycleModelMatchesSearch(
  model: MaxxMotorcycleModelSource,
  brand: MaxxMotorcycleBrandSource | undefined,
  search: string
): boolean {
  const needle = search.trim().toLowerCase()
  if (!needle) return true

  const haystack = [
    model.name,
    model.name_my,
    model.name_en,
    model.trim,
    model.variant,
    brand?.name,
    brand?.name_my,
    brand?.name_en,
  ]

  return haystack.some((value) => typeof value === "string" && value.toLowerCase().includes(needle))
}

/**
 * Requirement F7: a fitment row staff have not checked is shown as "ask the shop
 * to confirm", never as confirmed. The code is returned next to the label so the
 * storefront can keep its own translation in step with the backend wording.
 */
export const MAXX_VERIFICATION_LABELS = {
  guaranteed: "အတည်ပြုနိုင်သည်",
  confirm_with_shop: "ဆိုင်နှင့် အတည်ပြုပါ",
} as const

export type MaxxVerificationCode = keyof typeof MAXX_VERIFICATION_LABELS

export function resolveVerificationCode(isGuaranteed: unknown): MaxxVerificationCode {
  return isGuaranteed === true ? "guaranteed" : "confirm_with_shop"
}

export type MaxxCompatibilitySource = {
  id?: unknown
  product_id?: unknown
  variant_id?: unknown
  brand_id?: unknown
  model_id?: unknown
  year_from?: unknown
  year_to?: unknown
  variant?: unknown
  is_guaranteed?: unknown
  notes?: unknown
}

/**
 * A fitment row joined with the brand and model names, so a product page can
 * render "Honda Wave 125 · 2018-2020" without a second round trip (B5).
 */
export function toCompatibilityView(
  compatibility: MaxxCompatibilitySource,
  brand?: MaxxMotorcycleBrandSource,
  model?: MaxxMotorcycleModelSource
) {
  const verificationCode = resolveVerificationCode(compatibility.is_guaranteed)

  return {
    id: asText(compatibility.id),
    product_id: asText(compatibility.product_id),
    variant_id: firstText(compatibility.variant_id),
    brand_id: asText(compatibility.brand_id),
    brand_name: firstText(brand?.name, brand?.name_en, brand?.name_my),
    model_id: firstText(compatibility.model_id),
    model_name: firstText(model?.name, model?.name_en, model?.name_my),
    // Same pair under the names the store contract uses.
    motorcycle_model_id: firstText(compatibility.model_id),
    motorcycle_model_name: firstText(model?.name, model?.name_en, model?.name_my),
    year_from: asOptionalInteger(compatibility.year_from),
    year_to: asOptionalInteger(compatibility.year_to),
    variant: firstText(compatibility.variant),
    is_guaranteed: verificationCode === "guaranteed",
    verification_code: verificationCode,
    verification_label: MAXX_VERIFICATION_LABELS[verificationCode],
    // Fitment rows have no notes column yet; the key is part of the store
    // contract so the storefront can render it once staff can write notes.
    notes: firstText(compatibility.notes),
  }
}

