import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"
import { createMaxxCatalogRecordWorkflow } from "../../../../workflows/maxx/create-catalog-record"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const brandId = typeof req.query.brand_id === "string" ? req.query.brand_id : undefined
  const models = await service.listMotorcycleModels(brandId ? { brand_id: brandId } : {})
  res.json({ models })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const body = req.body as Record<string, unknown>
  if (typeof body.brand_id !== "string" || typeof body.name !== "string" || !body.name.trim()) {
    return res.status(400).json({ code: "INVALID_MOTORCYCLE_MODEL" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const brands = await service.listMotorcycleBrands({ id: body.brand_id }, { take: 1 })
  if (!brands[0]) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  const { result: model } = await createMaxxCatalogRecordWorkflow(req.scope).run({
    input: {
      kind: "model",
      data: {
        brand_id: body.brand_id,
        name: body.name.trim(),
        name_my: typeof body.name_my === "string" ? body.name_my : null,
        name_en: typeof body.name_en === "string" ? body.name_en : null,
        model_year: Number.isInteger(body.model_year) ? body.model_year : null,
        trim: typeof body.trim === "string" ? body.trim : null,
        variant: typeof body.variant === "string" ? body.variant : null,
        metadata: body.metadata ?? null,
      },
    },
  })
  res.status(201).json({ model })
}
