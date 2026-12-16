import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

const reportCache = new Map<string, { expiresAt: number; payload: Record<string, unknown> }>()

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const since = typeof req.query.from === "string" ? new Date(req.query.from) : undefined
  const until = typeof req.query.to === "string" ? new Date(req.query.to) : undefined
  if ((since && Number.isNaN(since.getTime())) || (until && Number.isNaN(until.getTime())) || (since && until && since > until)) {
    return res.status(400).json({ code: "INVALID_DATE_RANGE" })
  }
  const cacheKey = `${since?.toISOString() ?? ""}:${until?.toISOString() ?? ""}`
  const cached = reportCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return res.json(cached.payload)

  const service = req.scope.resolve(MAXX_MODULE)
  const pageSize = 500
  const orderStatusCounts: Record<string, number> = {}
  const paymentStatusCounts: Record<string, number> = {}
  const deliveryStatusCounts: Record<string, number> = {}
  const voucherUsage = new Map<string, { orders: number; discount_mmk: number }>()
  const productSales = new Map<string, { product_id: string; title: string; quantity: number; revenue_mmk: number }>()
  let orderCount = 0
  let paidOrderCount = 0
  let paidTotalMmk = 0
  let deliveredCount = 0
  let failedDeliveryCount = 0
  let deliveryDurationHours = 0
  let timedDeliveryCount = 0
  const increment = (counts: Record<string, number>, value: unknown) => {
    const state = String(value ?? "unknown")
    counts[state] = (counts[state] ?? 0) + 1
  }
  for (let skip = 0; ; skip += pageSize) {
    const batch = await service.listMaxxOrders(
      { ...(since || until ? { created_at: { ...(since ? { $gte: since } : {}), ...(until ? { $lte: until } : {}) } } : {}) },
      { take: pageSize, skip, select: ["id", "created_at", "order_status", "payment_status", "delivery_status", "total_mmk", "discount_mmk", "voucher_code", "items_snapshot", "dispatch_details", "delivery_tracking"], order: { created_at: "DESC", id: "DESC" } }
    )
    for (const order of batch) {
      orderCount++
      increment(orderStatusCounts, order.order_status)
      increment(paymentStatusCounts, order.payment_status)
      increment(deliveryStatusCounts, order.delivery_status)
      if (["delivered", "delivered_collected", "completed"].includes(order.delivery_status)) {
        deliveredCount++
        const dispatchedAt = (order.dispatch_details as Record<string, unknown> | null)?.dispatched_at
        const completedAt = (order.delivery_tracking as Record<string, unknown> | null)?.updated_at
        if (typeof dispatchedAt === "string" && typeof completedAt === "string") {
          const hours = (Date.parse(completedAt) - Date.parse(dispatchedAt)) / 3_600_000
          if (Number.isFinite(hours) && hours >= 0) { deliveryDurationHours += hours; timedDeliveryCount++ }
        }
      }
      if (["failed", "undelivered"].includes(order.delivery_status)) failedDeliveryCount++
      if (order.payment_status === "paid") {
        paidOrderCount++
        paidTotalMmk += Number(order.total_mmk)
        if (order.voucher_code) {
          const usage = voucherUsage.get(order.voucher_code) ?? { orders: 0, discount_mmk: 0 }
          usage.orders++
          usage.discount_mmk += Number(order.discount_mmk)
          voucherUsage.set(order.voucher_code, usage)
        }
        const items = Array.isArray(order.items_snapshot) ? order.items_snapshot : []
        for (const item of items as Array<Record<string, unknown>>) {
          if (typeof item.product_id !== "string") continue
          const current = productSales.get(item.product_id) ?? {
            product_id: item.product_id,
            title: String(item.product_title ?? item.title ?? ""),
            quantity: 0,
            revenue_mmk: 0,
          }
          const quantity = Number(item.quantity)
          const unitPrice = Number(item.unit_price_mmk)
          if (!Number.isFinite(quantity) || !Number.isFinite(unitPrice)) continue
          current.quantity += quantity
          current.revenue_mmk += quantity * unitPrice
          productSales.set(item.product_id, current)
        }
      }
    }
    if (batch.length < pageSize) break
  }
  const payload = {
    generated_at: new Date().toISOString(),
    orders_loaded: orderCount,
    order_status_counts: orderStatusCounts,
    payment_status_counts: paymentStatusCounts,
    delivery_status_counts: deliveryStatusCounts,
    range: { from: since?.toISOString() ?? null, to: until?.toISOString() ?? null },
    sales: {
      order_count: orderCount,
      paid_order_count: paidOrderCount,
      paid_total_mmk: paidTotalMmk,
    },
    top_products: [...productSales.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 20),
    voucher_usage: [...voucherUsage.entries()].map(([code, usage]) => ({ code, ...usage }))
      .sort((a, b) => b.orders - a.orders).slice(0, 20),
    delivery_performance: {
      delivered_count: deliveredCount,
      failed_count: failedDeliveryCount,
      average_dispatch_to_delivery_hours: timedDeliveryCount ? Math.round(deliveryDurationHours / timedDeliveryCount * 10) / 10 : null,
      timed_delivery_count: timedDeliveryCount,
    },
  }
  if (reportCache.size >= 20) reportCache.delete(reportCache.keys().next().value ?? "")
  reportCache.set(cacheKey, { expiresAt: Date.now() + 60_000, payload })
  res.json(payload)
}
