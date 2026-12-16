import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getAuthContext } from "../../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { createMaxxAfterSalesCaseWorkflow } from "../../../../../workflows/maxx/after-sales"

const caseTypes = ["wrong_item", "damaged_item", "missing_item", "undelivered", "return_request"]

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const auth = getAuthContext(req)
  if (auth?.actor_type !== "customer" || !auth.actor_id) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    return res.status(400).json({ code: "INVALID_PAGINATION" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const [order] = await service.listMaxxOrders({ id: req.params.order_id, customer_id: auth.actor_id }, { take: 1, select: ["id"] })
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const [cases, count] = await service.listAndCountAfterSalesCases(
    { order_id: order.id, customer_id: auth.actor_id },
    { take: limit, skip: offset, order: { created_at: "DESC" } }
  )
  res.json({ cases: cases.map((entry) => ({
    id: entry.id,
    case_type: entry.case_type,
    status: entry.status,
    notes: entry.notes,
    created_at: entry.created_at,
    resolution: entry.resolution && typeof entry.resolution === "object"
      ? { decision: (entry.resolution as Record<string, unknown>).decision,
        note: (entry.resolution as Record<string, unknown>).note }
      : null,
  })), count, limit, offset })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const auth = getAuthContext(req)
  if (auth?.actor_type !== "customer" || !auth.actor_id) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const body = req.body as Record<string, unknown>
  if (!caseTypes.includes(String(body.case_type))) return res.status(400).json({ code: "INVALID_AFTER_SALES_TYPE" })
  if (body.photo_urls !== undefined && (!Array.isArray(body.photo_urls) || body.photo_urls.some((url) => typeof url !== "string"))) {
    return res.status(400).json({ code: "INVALID_PHOTO_URLS" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({ id: req.params.order_id, customer_id: auth.actor_id }, { take: 1 })
  const order = orders[0]
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  const { result: afterSalesCase } = await createMaxxAfterSalesCaseWorkflow(req.scope).run({
    input: {
      data: {
        order_id: order.id,
        customer_id: auth.actor_id,
        case_type: String(body.case_type),
        item_references: body.item_references ?? null,
        notes: typeof body.notes === "string" ? body.notes : null,
        photo_urls: body.photo_urls ?? null,
      },
    },
  })
  res.status(201).json({ after_sales_case: afterSalesCase })
}
