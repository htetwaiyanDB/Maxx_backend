import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Writable } from "node:stream"
import ExcelJS from "exceljs"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

export type ReportPayload = {
  generated_at: string
  orders_loaded: number
  range: { from: string | null; to: string | null }
  sales: { order_count: number; paid_order_count: number; paid_total_mmk: number }
  sales_trend: { interval: "day" | "month"; points: Array<{ date: string; paid_total_mmk: number; order_count: number }>; previous_paid_total_mmk: number | null }
  top_products: Array<{ product_id: string; title: string; quantity: number; revenue_mmk: number }>
  voucher_usage: Array<{ code: string; orders: number; discount_mmk: number }>
  order_status_counts: Record<string, number>
  payment_status_counts: Record<string, number>
  delivery_status_counts: Record<string, number>
  delivery_performance: { delivered_count: number; failed_count: number; average_dispatch_to_delivery_hours: number | null; timed_delivery_count: number }
}

const reportCache = new Map<string, { expiresAt: number; payload: ReportPayload }>()
const pendingReports = new Map<string, Promise<ReportPayload>>()

export async function sendExcel(res: MedusaResponse, report: ReportPayload) {
  res.setHeader("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  res.setHeader("content-disposition", "attachment; filename=maxx-reports.xlsx")
  await writeReportExcel(res, report)
}

export async function writeReportExcel(stream: Writable, report: ReportPayload) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true })
  const addSheet = (name: string, columns: string[], rows: Array<Array<string | number | null>>) => {
    const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] })
    sheet.columns = columns.map((header) => ({ header, width: Math.max(18, Math.min(36, header.length + 6)) }))
    sheet.getRow(1).font = { bold: true }
    sheet.getRow(1).commit()
    rows.forEach((row) => sheet.addRow(row).commit())
    sheet.commit()
  }
  addSheet("Overview", ["Metric", "Value"], [
    ["From", report.range.from], ["To", report.range.to], ["Generated at", report.generated_at],
    ["Orders", report.sales.order_count], ["Paid orders", report.sales.paid_order_count],
    ["Paid total MMK", report.sales.paid_total_mmk], ["Delivered", report.delivery_performance.delivered_count],
    ["Failed delivery", report.delivery_performance.failed_count],
    ["Average dispatch to delivery hours", report.delivery_performance.average_dispatch_to_delivery_hours],
  ])
  addSheet("Best Sellers", ["Product", "Product ID", "Quantity", "Revenue MMK"],
    report.top_products.map((item) => [item.title, item.product_id, item.quantity, item.revenue_mmk]))
  addSheet("Voucher Usage", ["Code", "Paid orders", "Discount MMK"],
    report.voucher_usage.map((item) => [item.code, item.orders, item.discount_mmk]))
  addSheet("Order Status", ["Status", "Orders"], Object.entries(report.order_status_counts))
  addSheet("Payment Status", ["Status", "Orders"], Object.entries(report.payment_status_counts))
  addSheet("Delivery Status", ["Status", "Orders"], Object.entries(report.delivery_status_counts))
  await workbook.commit()
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const format = req.query.format
  if (format !== undefined && format !== "xlsx") return res.status(400).json({ code: "INVALID_REPORT_FORMAT" })
  if ((req.query.from !== undefined && typeof req.query.from !== "string") ||
      (req.query.to !== undefined && typeof req.query.to !== "string")) {
    return res.status(400).json({ code: "INVALID_DATE_RANGE" })
  }
  const from = typeof req.query.from === "string" ? req.query.from : undefined
  const to = typeof req.query.to === "string" ? req.query.to : undefined
  const since = from ? new Date(from) : undefined
  const until = to ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(to) ? `${to}T23:59:59.999Z` : to) : undefined
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/
  if ((since && Number.isNaN(since.getTime())) || (until && Number.isNaN(until.getTime())) ||
      (from && dateOnly.test(from) && since?.toISOString().slice(0, 10) !== from) ||
      (to && dateOnly.test(to) && until?.toISOString().slice(0, 10) !== to) ||
      (since && until && since > until)) {
    return res.status(400).json({ code: "INVALID_DATE_RANGE" })
  }
  const payload = await getReportPayload(req.scope, since, until)
  if (format === "xlsx") return sendExcel(res, payload)
  res.json(payload)
}

export async function getReportPayload(scope: MedusaRequest["scope"], since?: Date, until?: Date): Promise<ReportPayload> {
  const cacheKey = `${since?.toISOString() ?? ""}:${until?.toISOString() ?? ""}`
  const cached = reportCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.payload
  const pending = pendingReports.get(cacheKey)
  if (pending) return pending

  const request = buildReportPayload(scope, cacheKey, since, until)
  pendingReports.set(cacheKey, request)
  try {
    return await request
  } finally {
    pendingReports.delete(cacheKey)
  }
}

async function buildReportPayload(scope: MedusaRequest["scope"], cacheKey: string, since?: Date, until?: Date): Promise<ReportPayload> {
  const service = scope.resolve(MAXX_MODULE)
  const pageSize = 500
  const orderStatusCounts: Record<string, number> = {}
  const paymentStatusCounts: Record<string, number> = {}
  const deliveryStatusCounts: Record<string, number> = {}
  const voucherUsage = new Map<string, { orders: number; discount_mmk: number }>()
  const productSales = new Map<string, { product_id: string; title: string; quantity: number; revenue_mmk: number }>()
  const trendEnd = until ?? new Date()
  const trendDays = since ? Math.floor((trendEnd.getTime() - since.getTime()) / 86_400_000) + 1 : Infinity
  const trendInterval = trendDays <= 31 ? "day" : "month"
  const lastTwelveMonths = new Date(Date.UTC(trendEnd.getUTCFullYear(), trendEnd.getUTCMonth() - 11, 1))
  const trendStart = trendInterval === "day"
    ? new Date(Date.UTC(since!.getUTCFullYear(), since!.getUTCMonth(), since!.getUTCDate()))
    : since ? new Date(Math.max(Date.UTC(since.getUTCFullYear(), since.getUTCMonth(), 1), lastTwelveMonths.getTime())) : lastTwelveMonths
  const trendEndDay = new Date(Date.UTC(trendEnd.getUTCFullYear(), trendEnd.getUTCMonth(), trendEnd.getUTCDate()))
  const trend = new Map<string, { date: string; paid_total_mmk: number; order_count: number }>()
  for (const day = new Date(trendStart); day <= trendEndDay; trendInterval === "day" ? day.setUTCDate(day.getUTCDate() + 1) : day.setUTCMonth(day.getUTCMonth() + 1)) {
    const date = day.toISOString().slice(0, trendInterval === "day" ? 10 : 7)
    trend.set(date, { date, paid_total_mmk: 0, order_count: 0 })
  }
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
      const createdAt = new Date(order.created_at)
      if (!Number.isNaN(createdAt.getTime())) {
        const bucket = trend.get(createdAt.toISOString().slice(0, trendInterval === "day" ? 10 : 7))
        if (bucket) {
          bucket.order_count++
          if (order.payment_status === "paid") bucket.paid_total_mmk += Number(order.total_mmk)
        }
      }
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
  let previousPaidTotalMmk: number | null = null
  if (since && trendDays >= 1 && trendDays <= 31) {
    previousPaidTotalMmk = 0
    const previousEnd = new Date(since.getTime() - 1)
    const previousStart = new Date(previousEnd.getTime() - (trendEnd.getTime() - since.getTime()))
    for (let skip = 0; ; skip += pageSize) {
      const batch = await service.listMaxxOrders(
        { created_at: { $gte: previousStart, $lte: previousEnd } },
        { take: pageSize, skip, select: ["payment_status", "total_mmk"], order: { created_at: "DESC", id: "DESC" } }
      )
      for (const order of batch) if (order.payment_status === "paid") previousPaidTotalMmk += Number(order.total_mmk)
      if (batch.length < pageSize) break
    }
  }
  const payload: ReportPayload = {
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
    sales_trend: { interval: trendInterval, points: [...trend.values()], previous_paid_total_mmk: previousPaidTotalMmk },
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
  return payload
}
