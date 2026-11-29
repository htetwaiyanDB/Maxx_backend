import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"
import { createMaxxCatalogRecordWorkflow } from "../../../../workflows/maxx/create-catalog-record"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const brands = await service.listMotorcycleBrands({})
  res.json({ brands })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const body = req.body as Record<string, unknown>
  if (typeof body.name !== "string" || !body.name.trim() || typeof body.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)) {
    return res.status(400).json({ code: "INVALID_MOTORCYCLE_BRAND" })
  }
  const { result: brand } = await createMaxxCatalogRecordWorkflow(req.scope).run({
    input: {
      kind: "brand",
      data: {
        name: body.name.trim(),
        name_my: typeof body.name_my === "string" ? body.name_my : null,
        name_en: typeof body.name_en === "string" ? body.name_en : null,
        slug: body.slug,
        sort_order: Number.isInteger(body.sort_order) ? body.sort_order : 0,
      },
    },
  })
  res.status(201).json({ brand })
}
