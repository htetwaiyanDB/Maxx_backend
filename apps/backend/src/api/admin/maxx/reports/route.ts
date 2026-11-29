import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({}, { take: 10000, order: { created_at: "DESC" } })
  const counts = (key: "order_status" | "payment_status" | "delivery_status") => orders.reduce((result: Record<string, number>, order: Record<string, any>) => {
    const state = String(order[key] ?? "unknown")
    result[state] = (result[state] ?? 0) + 1
    return result
  }, {})
  const since = typeof req.query.from === "string" ? new Date(req.query.from) : undefined
  const until = typeof req.query.to === "string" ? new Date(req.query.to) : undefined
  if ((since && Number.isNaN(since.getTime())) || (until && Number.isNaN(until.getTime()))) {
    return res.status(400).json({ code: "INVALID_DATE_RANGE" })
  }
  const filtered = orders.filter((order: Record<string, any>) => {
    const created = new Date(order.created_at)
    return (!since || created >= since) && (!until || created <= until)
  })
  res.json({
    generated_at: new Date().toISOString(),
    orders_loaded: orders.length,
    order_status_counts: counts("order_status"),
    payment_status_counts: counts("payment_status"),
    delivery_status_counts: counts("delivery_status"),
    range: { from: since?.toISOString() ?? null, to: until?.toISOString() ?? null },
    sales: {
      order_count: filtered.length,
      paid_order_count: filtered.filter((order: Record<string, any>) => order.payment_status === "paid").length,
      paid_total_mmk: filtered.filter((order: Record<string, any>) => order.payment_status === "paid").reduce((sum: number, order: Record<string, any>) => sum + Number(order.total_mmk), 0),
    },
  })
}
