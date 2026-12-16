import { once } from "node:events"
import { randomUUID } from "node:crypto"
import { Writable } from "node:stream"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, createWorkflow, StepResponse, transform } from "@medusajs/framework/workflows-sdk"
import { notifyOnFailureStep, sendNotificationsStep } from "@medusajs/medusa/core-flows"
import ExcelJS from "exceljs"
import { getReportPayload, writeReportExcel, type ReportPayload } from "../../api/admin/maxx/reports/route"
import { adminOrderExportOptions, parseAdminOrderListQuery } from "../../lib/maxx-admin-orders"
import { MAXX_MODULE } from "../../modules/maxx"

export type MaxxReportExportInput = {
  kind: "summary" | "orders"
  format: "csv" | "xlsx"
  query: Record<string, string>
  to: string
}

type ExportedFile = { id: string; filename: string; url: string; mimeType: string }

function csv(value: unknown) {
  const raw = String(value ?? "")
  const safe = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replace(/"/g, '""')}"`
}

function reportCsv(report: ReportPayload) {
  const rows: Array<Array<string | number | null>> = [
    ["Report", "From", "To", "Value"],
    ["Orders", report.range.from, report.range.to, report.sales.order_count],
    ["Paid orders", report.range.from, report.range.to, report.sales.paid_order_count],
    ["Paid total MMK", report.range.from, report.range.to, report.sales.paid_total_mmk],
    ["Delivered", report.range.from, report.range.to, report.delivery_performance.delivered_count],
    ["Failed delivery", report.range.from, report.range.to, report.delivery_performance.failed_count],
    ["Average dispatch to delivery hours", report.range.from, report.range.to, report.delivery_performance.average_dispatch_to_delivery_hours],
    [],
    ["Best sellers", "Quantity", "Revenue MMK"],
    ...report.top_products.map((item) => [item.title || item.product_id, item.quantity, item.revenue_mmk]),
    [],
    ["Voucher usage", "Paid orders", "Discount MMK"],
    ...report.voucher_usage.map((item) => [item.code, item.orders, item.discount_mmk]),
  ]
  return `\uFEFF${rows.map((row) => row.map(csv).join(",")).join("\r\n")}`
}

async function writeOrdersCsv(stream: Writable, service: ReturnType<typeof resolveMaxxService>, query: ReturnType<typeof parseAdminOrderListQuery> & { ok: true }) {
  const headers = ["order_id", "created_at", "order_status", "payment_status", "delivery_status", "customer_name", "phone_number", "region", "township", "subtotal_mmk", "discount_mmk", "delivery_fee_mmk", "total_mmk"]
  stream.write(`\uFEFF${headers.join(",")}\r\n`)
  for (let skip = 0; ; skip += query.query.take) {
    const orders = await service.listMaxxOrders(query.query.filter as Parameters<typeof service.listMaxxOrders>[0], { take: query.query.take, skip, order: query.query.order })
    for (const order of orders) {
      const line = [order.display_id, order.created_at, order.order_status, order.payment_status, order.delivery_status, order.customer_name, order.phone_number, order.region, order.township, order.subtotal_mmk, order.discount_mmk, order.delivery_fee_mmk, order.total_mmk].map(csv).join(",")
      if (!stream.write(`${line}\r\n`)) await once(stream, "drain")
    }
    if (orders.length < query.query.take) break
  }
  stream.end()
}

async function writeOrdersExcel(stream: Writable, service: ReturnType<typeof resolveMaxxService>, query: ReturnType<typeof parseAdminOrderListQuery> & { ok: true }) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true })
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
  for (let skip = 0; ; skip += query.query.take) {
    const orders = await service.listMaxxOrders(query.query.filter as Parameters<typeof service.listMaxxOrders>[0], { take: query.query.take, skip, order: query.query.order })
    for (const order of orders) {
      sheet.addRow([
        order.display_id, order.created_at instanceof Date ? order.created_at.toISOString() : String(order.created_at ?? ""),
        order.order_status, order.payment_status, order.delivery_status, order.customer_name, order.phone_number,
        order.region, order.township, Number(order.subtotal_mmk), Number(order.discount_mmk),
        Number(order.delivery_fee_mmk), Number(order.total_mmk),
      ]).commit()
    }
    if (orders.length < query.query.take) break
  }
  sheet.commit()
  await workbook.commit()
}

function resolveMaxxService(container: Parameters<typeof getReportPayload>[0]) {
  return container.resolve(MAXX_MODULE)
}

export const exportMaxxReportFileStepId = "export-maxx-report-file"
export const exportMaxxReportFileStep = createStep<MaxxReportExportInput, ExportedFile, string>(
  exportMaxxReportFileStepId,
  async (input: MaxxReportExportInput, { container }) => {
    const parsed = parseAdminOrderListQuery(input.query, adminOrderExportOptions())
    if (!parsed.ok) throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.code)

    const fileModule = container.resolve(Modules.FILE)
    const mimeType = input.format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    const filename = `${Date.now()}-${randomUUID()}-maxx-${input.kind}.${input.format}`
    const { writeStream, promise, fileKey } = await fileModule.getUploadStream({ filename, mimeType })
    try {
      if (input.kind === "summary") {
        const dateFilter = parsed.query.filter.created_at as { $gte?: Date; $lte?: Date } | undefined
        const report = await getReportPayload(container, dateFilter?.$gte, dateFilter?.$lte)
        if (input.format === "csv") writeStream.end(reportCsv(report))
        else await writeReportExcel(writeStream, report)
      } else {
        const service = resolveMaxxService(container)
        if (input.format === "csv") await writeOrdersCsv(writeStream, service, parsed)
        else await writeOrdersExcel(writeStream, service, parsed)
      }
      await promise
      const file = await fileModule.retrieveFile(fileKey)
      return new StepResponse<ExportedFile, string>({ id: fileKey, filename, url: file.url, mimeType }, fileKey)
    } catch (error) {
      writeStream.destroy()
      void promise.catch(() => undefined)
      await fileModule.deleteFiles(fileKey).catch(() => undefined)
      throw error
    }
  },
  async (fileId, { container }) => {
    if (fileId) await container.resolve(Modules.FILE).deleteFiles(fileId)
  }
)

export const exportMaxxReportWorkflowId = "export-maxx-report"
export const exportMaxxReportWorkflow = createWorkflow(exportMaxxReportWorkflowId, (input: MaxxReportExportInput) => {
  const file = exportMaxxReportFileStep(input).config({ async: true, backgroundExecution: true })
  const failure = transform({ input }, ({ input: value }) => [{
    to: value.to, channel: "feed", template: "admin-ui",
    data: { title: "Report export", description: "The export failed. Please try again." },
  }])
  notifyOnFailureStep(failure)
  const success = transform({ input, file }, ({ input: value, file: result }) => [{
    to: value.to, channel: "feed", template: "admin-ui",
    data: {
      title: value.kind === "summary" ? "Report export" : "Order export",
      description: "Your export is ready to download.",
      file: { filename: result.filename, url: result.url, mimeType: result.mimeType },
    },
  }])
  sendNotificationsStep(success)
})
