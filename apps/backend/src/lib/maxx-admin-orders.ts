import { countOrderItems, readOrderItems } from "./maxx-customer-view"
import { isMaxxDeliveryStatus, isMaxxOrderStatus, isMaxxPaymentStatus } from "./maxx-status"

/**
 * Query parsing and row projection for the staff order screens.
 *
 * `GET /admin/maxx/orders` (the dashboard table) and
 * `GET /admin/maxx/reports/orders-csv` (the export) read the same rows, so the
 * filter grammar lives here: a value the parser rejects is a 400 in both routes
 * instead of one of them silently ignoring it.
 *
 * Status filters are validated against the canonical lists in `maxx-status`, so a
 * typo can never turn into an empty table that looks like "no orders".
 */

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100
const EXPORT_PAGE_SIZE = 500
const SORT_NEWEST = "newest"
const SORT_OLDEST = "oldest"
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const END_OF_DAY = "T23:59:59.999Z"

export type AdminOrderListQuery = {
  filter: Record<string, unknown>
  take: number
  skip: number
  order: { created_at: "ASC" | "DESC"; id: "ASC" | "DESC" }
}

export type AdminOrderListQueryResult =
  | { ok: true; query: AdminOrderListQuery }
  | { ok: false; code: string }

export type AdminOrderRow = {
  id: string
  display_id: string
  customer_id: string | null
  customer_name: string
  phone_number: string
  region: string
  township: string
  delivery_preference: string
  order_status: string
  payment_status: string
  delivery_status: string
  total_mmk: number
  discount_mmk: number
  item_count: number
  voucher_code: string | null
  cancelled_reason: string | null
  created_at: string | null
  updated_at: string | null
  reservation_expires_at: string | null
  confirmed_at: string | null
}

/** Express repeats a param as an array; the last value wins, as in the store routes. */
function readString(value: unknown): string | null {
  const raw = Array.isArray(value) ? value[value.length - 1] : value
  return typeof raw === "string" ? raw : null
}

/** Absent params fall back to the default; a present but malformed one is a 400. */
function readCount(value: unknown, fallback: number): number | null {
  const raw = readString(value)
  if (raw === null || !raw.trim()) return fallback
  const parsed = Number(raw)
  return Number.isInteger(parsed) ? parsed : null
}

/** `?order_status=confirmed,preparing` (or a repeated param) narrows the list. */
function readStatuses(value: unknown, isValid: (entry: unknown) => boolean): string[] | null {
  if (value === undefined || value === null) return []
  const raw = Array.isArray(value) ? value : (readString(value) ?? "").split(",")
  const statuses = raw.map((entry) => (typeof entry === "string" ? entry.trim() : "")).filter(Boolean)
  if (!statuses.length) return []
  if (!statuses.every((status) => isValid(status))) return null
  return [...new Set(statuses)]
}

/**
 * `2026-12-01` on the upper bound means the whole day, so it is widened to
 * `23:59:59.999Z`; a full ISO timestamp is used as given.
 */
function readDate(value: unknown, bound: "start" | "end"): Date | null | "invalid" {
  const raw = readString(value)?.trim()
  if (!raw) return null
  const parsed = new Date(DATE_ONLY_PATTERN.test(raw) && bound === "end" ? `${raw}${END_OF_DAY}` : raw)
  return Number.isNaN(parsed.getTime()) ? "invalid" : parsed
}

/**
 * Turns the dashboard's query string into a module filter plus pagination.
 * Returns a stable code instead of throwing so both routes answer 400 the same way.
 */
export function parseAdminOrderListQuery(
  query: Record<string, unknown>,
  options: { defaultLimit?: number; maxLimit?: number; allowPagination?: boolean } = {}
): AdminOrderListQueryResult {
  const defaultLimit = options.defaultLimit ?? DEFAULT_LIMIT
  const maxLimit = options.maxLimit ?? MAX_LIMIT
  const allowPagination = options.allowPagination ?? true

  // Exports use the same filters as the table, but must ignore its page size.
  const limit = allowPagination ? readCount(query.limit, defaultLimit) : defaultLimit
  if (limit === null || limit < 1 || limit > maxLimit) return { ok: false, code: "INVALID_LIMIT" }

  const offset = allowPagination ? readCount(query.offset, 0) : 0
  if (offset === null || offset < 0) return { ok: false, code: "INVALID_OFFSET" }

  const orderStatuses = readStatuses(query.order_status, isMaxxOrderStatus)
  if (orderStatuses === null) return { ok: false, code: "INVALID_ORDER_STATUS_FILTER" }

  const paymentStatuses = readStatuses(query.payment_status, isMaxxPaymentStatus)
  if (paymentStatuses === null) return { ok: false, code: "INVALID_PAYMENT_STATUS_FILTER" }

  const deliveryStatuses = readStatuses(query.delivery_status, isMaxxDeliveryStatus)
  if (deliveryStatuses === null) return { ok: false, code: "INVALID_DELIVERY_STATUS_FILTER" }

  const from = readDate(query.from, "start")
  const to = readDate(query.to, "end")
  if (from === "invalid" || to === "invalid") return { ok: false, code: "INVALID_DATE_RANGE" }
  if (from && to && from > to) return { ok: false, code: "INVALID_DATE_RANGE" }

  const sort = (readString(query.sort) ?? "").trim().toLowerCase()
  if (sort && sort !== SORT_NEWEST && sort !== SORT_OLDEST) return { ok: false, code: "INVALID_SORT" }

  const search = (readString(query.q) ?? "").trim()
  const filter: Record<string, unknown> = {}

  if (orderStatuses.length) filter.order_status = orderStatuses
  if (paymentStatuses.length) filter.payment_status = paymentStatuses
  if (deliveryStatuses.length) filter.delivery_status = deliveryStatuses
  if (from || to) {
    filter.created_at = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) }
  }
  if (search) {
    // Substring match so staff can paste any part of the order number, the phone
    // number or the customer name they were given on the phone.
    const pattern = `%${search}%`
    filter.$or = [
      { display_id: { $ilike: pattern } },
      { phone_number: { $ilike: pattern } },
      { customer_name: { $ilike: pattern } },
    ]
  }

  return {
    ok: true,
    query: {
      filter,
      take: limit,
      skip: offset,
      order: {
        created_at: sort === SORT_OLDEST ? "ASC" : "DESC",
        id: sort === SORT_OLDEST ? "ASC" : "DESC",
      },
    },
  }
}

/** The CSV export reads every matching row in bounded batches. */
export function adminOrderExportOptions() {
  return { defaultLimit: EXPORT_PAGE_SIZE, maxLimit: EXPORT_PAGE_SIZE, allowPagination: false }
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : ""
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

/**
 * One row of the staff list. `items_snapshot` is counted, not returned: the table
 * shows a line count and the detail screens read the full snapshot.
 */
export function toAdminOrderRow(order: Record<string, unknown>): AdminOrderRow {
  return {
    id: asText(order.id),
    display_id: asText(order.display_id),
    customer_id: firstText(order.customer_id),
    customer_name: asText(order.customer_name),
    phone_number: asText(order.phone_number),
    region: asText(order.region),
    township: asText(order.township),
    delivery_preference: asText(order.delivery_preference),
    order_status: asText(order.order_status),
    payment_status: asText(order.payment_status),
    delivery_status: asText(order.delivery_status),
    total_mmk: asAmount(order.total_mmk),
    discount_mmk: asAmount(order.discount_mmk),
    item_count: countOrderItems(readOrderItems(order)),
    voucher_code: firstText(order.voucher_code),
    cancelled_reason: firstText(order.cancelled_reason),
    created_at: asIsoString(order.created_at),
    updated_at: asIsoString(order.updated_at),
    reservation_expires_at: asIsoString(order.reservation_expires_at),
    confirmed_at: asIsoString(order.confirmed_at),
  }
}
