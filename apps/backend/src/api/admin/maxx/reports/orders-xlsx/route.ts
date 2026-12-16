import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import ExcelJS from "exceljs"
import { adminOrderExportOptions, parseAdminOrderListQuery } from "../../../../../lib/maxx-admin-orders"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { requireStaff } from "../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const parsed = parseAdminOrderListQuery(req.query as Record<string, unknown>, adminOrderExportOptions())
  if (!parsed.ok) return res.status(400).json({ code: parsed.code })

  const service = req.scope.resolve(MAXX_MODULE)
  res.setHeader("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  res.setHeader("content-disposition", "attachment; filename=maxx-orders.xlsx")
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true })
  const sheet = workbook.addWorksheet("Orders", { views: [{ state: "frozen", ySplit: 1 }] })
  sheet.columns = [
    { header: "Order ID", width: 24 }, { header: "Created at", width: 26 },
    { header: "Order status", width: 22 }, { header: "Payment status", width: 20 },
    { header: "Delivery status", width: 22 }, { header: "Customer", width: 30 },
    { header: "Phone", width: 20 }, { header: "Region", width: 24 },
    { header: "Township", width: 24 }, { header: "Subtotal MMK", width: 18 },
    { header: "Discount MMK", width: 18 }, { header: "Delivery fee MMK", width: 20 },
    { header: "Total MMK", width: 18 },
  ]
  sheet.getRow(1).font = { bold: true }
  sheet.getRow(1).commit()

  for (let skip = 0; ; skip += parsed.query.take) {
    const orders = await service.listMaxxOrders(
      parsed.query.filter as Parameters<typeof service.listMaxxOrders>[0],
      { take: parsed.query.take, skip, order: parsed.query.order }
    )
    for (const order of orders) {
      if (res.destroyed) return
      sheet.addRow([
        order.display_id, order.created_at instanceof Date ? order.created_at.toISOString() : String(order.created_at ?? ""), order.order_status, order.payment_status, order.delivery_status,
        order.customer_name, order.phone_number, order.region, order.township,
        Number(order.subtotal_mmk), Number(order.discount_mmk), Number(order.delivery_fee_mmk), Number(order.total_mmk),
      ]).commit()
    }
    if (orders.length < parsed.query.take) break
  }
  sheet.commit()
  await workbook.commit()
}
