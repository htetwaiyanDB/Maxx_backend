import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { requireStaff } from "../../helpers"

function csv(value: unknown) {
  const raw = String(value ?? "")
  const text = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${text.replace(/"/g, '""')}"`
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const orders = await service.listMaxxOrders({}, { take: 10000, order: { created_at: "DESC" } })
  const lines = [
    ["order_id", "created_at", "order_status", "payment_status", "delivery_status", "customer_name", "region", "township", "subtotal_mmk", "discount_mmk", "delivery_fee_mmk", "total_mmk"].join(","),
    ...orders.map((order: Record<string, any>) => [order.display_id, order.created_at, order.order_status, order.payment_status, order.delivery_status, order.customer_name, order.region, order.township, order.subtotal_mmk, order.discount_mmk, order.delivery_fee_mmk, order.total_mmk].map(csv).join(",")),
  ]
  res.setHeader("content-type", "text/csv; charset=utf-8")
  res.setHeader("content-disposition", "attachment; filename=maxx-orders.csv")
  res.send(`\uFEFF${lines.join("\r\n")}`)
}
