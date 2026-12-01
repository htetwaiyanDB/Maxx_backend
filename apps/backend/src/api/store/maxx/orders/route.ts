import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { toOrderSummary } from "../../../../lib/maxx-customer-view"
import { requireCustomerId } from "../../../../lib/request-auth"
import { isMaxxOrderStatus } from "../../../../lib/maxx-status"
import { MAXX_MODULE } from "../../../../modules/maxx"

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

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

/** `?status=confirmed,preparing` (or a repeated param) narrows the list. */
function readStatuses(value: unknown): string[] | null {
  const raw = Array.isArray(value) ? value : readString(value)?.split(",") ?? []
  const statuses = raw.map((entry) => entry.trim()).filter(Boolean)
  if (!statuses.length) return []
  if (!statuses.every((status) => isMaxxOrderStatus(status))) return null
  return [...new Set(statuses)]
}

/**
 * My Orders (B1). The customer id comes from the verified session, never from the
 * query string, so the list can only ever contain the caller's own orders.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })

  const limit = readCount(req.query.limit, DEFAULT_LIMIT)
  const offset = readCount(req.query.offset, 0)
  const statuses = readStatuses(req.query.status)
  if (limit === null || limit < 1 || limit > MAX_LIMIT) {
    return res.status(400).json({ code: "INVALID_LIMIT", max_limit: MAX_LIMIT })
  }
  if (offset === null || offset < 0) return res.status(400).json({ code: "INVALID_OFFSET" })
  if (statuses === null) return res.status(400).json({ code: "INVALID_ORDER_STATUS_FILTER" })

  const service = req.scope.resolve(MAXX_MODULE)
  const [orders, count] = await service.listAndCountMaxxOrders(
    {
      customer_id: customerId,
      ...(statuses.length ? { order_status: statuses } : {}),
    },
    { take: limit, skip: offset, order: { created_at: "DESC" } }
  )

  res.json({
    orders: orders.map((order) => toOrderSummary(order)),
    count,
    limit,
    offset,
  })
}
