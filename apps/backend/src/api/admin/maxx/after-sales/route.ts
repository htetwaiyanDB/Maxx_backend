import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  const status = req.query.status
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 ||
      (status !== undefined && !["open", "approved", "rejected"].includes(String(status)))) {
    return res.status(400).json({ code: "INVALID_CASE_QUERY" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const [cases, count] = await service.listAndCountAfterSalesCases(
    status ? { status: String(status) } : {},
    { take: limit, skip: offset, order: { created_at: "DESC" } }
  )
  res.json({ cases, count, limit, offset })
}
