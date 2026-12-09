import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"
import { createMaxxCatalogRecordWorkflow } from "../../../../workflows/maxx/create-catalog-record"
import { parseModelChanges } from "./validation"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const brandId = typeof req.query.brand_id === "string" ? req.query.brand_id : undefined
  const models = []
  const take = 100
  for (let skip = 0; ; skip += take) {
    const page = await service.listMotorcycleModels(
      brandId ? { brand_id: brandId } : {},
      { take, skip, order: { brand_id: "ASC", name: "ASC", model_year: "ASC", id: "ASC" } }
    )
    models.push(...page)
    if (page.length < take) break
  }
  res.json({ models })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const changes = parseModelChanges(req.body)
  if (!changes?.brand_id || !changes.name) return res.status(400).json({ code: "INVALID_MOTORCYCLE_MODEL" })
  const service = req.scope.resolve(MAXX_MODULE)
  const brands = await service.listMotorcycleBrands({ id: changes.brand_id }, { take: 1 })
  if (!brands[0]) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  const { result: model } = await createMaxxCatalogRecordWorkflow(req.scope).run({
    input: {
      kind: "model",
      data: {
        brand_id: changes.brand_id,
        name: changes.name,
        name_my: changes.name_my ?? null,
        name_en: changes.name_en ?? null,
        model_year: changes.model_year ?? null,
        trim: changes.trim ?? null,
        variant: changes.variant ?? null,
        is_active: changes.is_active ?? true,
      },
    },
  })
  res.status(201).json({ model })
}
