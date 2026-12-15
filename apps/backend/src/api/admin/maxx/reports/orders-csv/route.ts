import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { adminOrderExportOptions, parseAdminOrderListQuery } from "../../../../../lib/maxx-admin-orders"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { requireStaff } from "../../helpers"

function csv(value: unknown) {
  const raw = String(value ?? "")
  const text = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${text.replace(/"/g, '""')}"`
}

function waitForDrain(res: MedusaResponse): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      res.off("drain", finish)
      res.off("close", finish)
      resolve()
    }
    res.once("drain", finish)
    res.once("close", finish)
  })
}

/**
 * CSV export of the staff order list. It accepts the same filters as
 * `GET /admin/maxx/orders`, so exporting what the dashboard shows is one URL: a
 * status or date the list route rejects is a 400 here too, never a silently
 * unfiltered file.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return

  const parsed = parseAdminOrderListQuery(req.query as Record<string, unknown>, adminOrderExportOptions())
  if (!parsed.ok) return res.status(400).json({ code: parsed.code })

  const service = req.scope.resolve(MAXX_MODULE)
  res.setHeader("content-type", "text/csv; charset=utf-8")
  res.setHeader("content-disposition", "attachment; filename=maxx-orders.csv")
  res.write(`\uFEFF${["order_id", "created_at", "order_status", "payment_status", "delivery_status", "customer_name", "phone_number", "region", "township", "subtotal_mmk", "discount_mmk", "delivery_fee_mmk", "total_mmk"].join(",")}\r\n`)

  for (let skip = 0; ; skip += parsed.query.take) {
    const orders = await service.listMaxxOrders(
      parsed.query.filter as Parameters<typeof service.listMaxxOrders>[0],
      { take: parsed.query.take, skip, order: parsed.query.order }
    )
    for (const order of orders) {
      if (res.destroyed) return
      const line = [order.display_id, order.created_at, order.order_status, order.payment_status, order.delivery_status, order.customer_name, order.phone_number, order.region, order.township, order.subtotal_mmk, order.discount_mmk, order.delivery_fee_mmk, order.total_mmk].map(csv).join(",")
      if (!res.write(`${line}\r\n`)) await waitForDrain(res)
    }
    if (orders.length < parsed.query.take) break
  }

  res.end()
}
