import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { adminOrderExportOptions, parseAdminOrderListQuery } from "../../../../../lib/maxx-admin-orders"
import { exportMaxxReportWorkflow, type MaxxReportExportInput } from "../../../../../workflows/maxx/export-report"
import { requireStaff } from "../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const staffId = requireStaff(req, res)
  if (!staffId) return

  const body = req.body as Partial<Pick<MaxxReportExportInput, "kind" | "format">> | null
  const kind = body?.kind
  const format = body?.format
  if (kind !== "summary" && kind !== "orders") return res.status(400).json({ code: "INVALID_EXPORT_KIND" })
  if (format !== "csv" && format !== "xlsx") return res.status(400).json({ code: "INVALID_EXPORT_FORMAT" })

  const query: Record<string, string> = {}
  for (const key of ["from", "to", "q", "order_status", "payment_status", "delivery_status", "sort"]) {
    const value = req.query[key]
    if (value === undefined) continue
    if (typeof value !== "string") return res.status(400).json({ code: "INVALID_EXPORT_FILTER" })
    query[key] = value
  }
  const parsed = parseAdminOrderListQuery(query, adminOrderExportOptions())
  if (!parsed.ok) return res.status(400).json({ code: parsed.code })

  const { transaction } = await exportMaxxReportWorkflow(req.scope).run({
    input: { kind, format, query, to: staffId },
  })
  return res.status(202).json({ transaction_id: transaction.transactionId })
}
