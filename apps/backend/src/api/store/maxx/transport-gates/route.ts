import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const region = typeof req.query.region === "string" ? req.query.region.trim() : ""
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  if (region.length > 120 || !Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    return res.status(400).json({ code: "INVALID_TRANSPORT_QUERY" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const [gates, count] = await service.listAndCountTransportGates(
    { is_active: true, ...(region ? { region } : {}) },
    { take: limit, skip: offset, select: ["id", "code", "company_name", "gate_name", "region", "township"], order: { company_name: "ASC" } }
  )
  res.json({ gates, count, limit, offset })
}
