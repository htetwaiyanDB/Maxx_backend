import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const since = typeof req.query.from === "string" ? new Date(req.query.from) : undefined
  const until = typeof req.query.to === "string" ? new Date(req.query.to) : undefined
  if ((since && Number.isNaN(since.getTime())) || (until && Number.isNaN(until.getTime())) || (since && until && since > until)) {
    return res.status(400).json({ code: "INVALID_DATE_RANGE" })
  }

  const service = req.scope.resolve(MAXX_MODULE)
  const pageSize = 500
  const orderStatusCounts: Record<string, number> = {}
  const paymentStatusCounts: Record<string, number> = {}
  const deliveryStatusCounts: Record<string, number> = {}
  const [, ordersLoaded] = await service.listAndCountMaxxOrders({}, { take: 1, select: ["id"] })
  let orderCount = 0
  let paidOrderCount = 0
  let paidTotalMmk = 0
  const increment = (counts: Record<string, number>, value: unknown) => {
    const state = String(value ?? "unknown")
    counts[state] = (counts[state] ?? 0) + 1
  }
  for (let skip = 0; ; skip += pageSize) {
    const batch = await service.listMaxxOrders(
      { ...(since || until ? { created_at: { ...(since ? { $gte: since } : {}), ...(until ? { $lte: until } : {}) } } : {}) },
      { take: pageSize, skip, select: ["id", "created_at", "order_status", "payment_status", "delivery_status", "total_mmk"], order: { created_at: "DESC", id: "DESC" } }
    )
    for (const order of batch) {
      orderCount++
      increment(orderStatusCounts, order.order_status)
      increment(paymentStatusCounts, order.payment_status)
      increment(deliveryStatusCounts, order.delivery_status)
      if (order.payment_status === "paid") {
        paidOrderCount++
        paidTotalMmk += Number(order.total_mmk)
      }
    }
    if (batch.length < pageSize) break
  }
  res.json({
    generated_at: new Date().toISOString(),
    orders_loaded: ordersLoaded,
    order_status_counts: orderStatusCounts,
    payment_status_counts: paymentStatusCounts,
    delivery_status_counts: deliveryStatusCounts,
    range: { from: since?.toISOString() ?? null, to: until?.toISOString() ?? null },
    sales: {
      order_count: orderCount,
      paid_order_count: paidOrderCount,
      paid_total_mmk: paidTotalMmk,
    },
  })
}
