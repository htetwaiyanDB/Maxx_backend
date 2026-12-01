import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { parseAdminOrderListQuery, toAdminOrderRow } from "../../../../lib/maxx-admin-orders"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

/**
 * The staff order list behind the dashboard's MaxX Orders page.
 *
 * MaxX checkout writes to the module's own `maxx_order` table (not Medusa's core
 * `order`), so the built-in Orders page never lists these rows: this route is the
 * read side the custom page needs. Filters, pagination and the 400 codes are the
 * same ones `reports/orders-csv` uses, so the table and the export cannot drift.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ORDER")) return

  const parsed = parseAdminOrderListQuery(req.query as Record<string, unknown>)
  if (!parsed.ok) return res.status(400).json({ code: parsed.code })

  const service = req.scope.resolve(MAXX_MODULE)
  const [orders, count] = await service.listAndCountMaxxOrders(
    parsed.query.filter as Parameters<typeof service.listAndCountMaxxOrders>[0],
    { take: parsed.query.take, skip: parsed.query.skip, order: parsed.query.order }
  )

  res.json({
    orders: orders.map((order) => toAdminOrderRow(order as Record<string, unknown>)),
    count,
    limit: parsed.query.take,
    offset: parsed.query.skip,
  })
}
