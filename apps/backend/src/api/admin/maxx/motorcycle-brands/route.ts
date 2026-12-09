import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"
import { createMaxxCatalogRecordWorkflow } from "../../../../workflows/maxx/create-catalog-record"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const service = req.scope.resolve(MAXX_MODULE)
  const brands = []
  const take = 100
  for (let skip = 0; ; skip += take) {
    const page = await service.listMotorcycleBrands({}, { take, skip, order: { sort_order: "ASC", slug: "ASC" } })
    brands.push(...page)
    if (page.length < take) break
  }
  res.json({ brands })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const body = (req.body ?? {}) as Record<string, unknown>
  if (typeof body.name !== "string" || !body.name.trim() || typeof body.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.slug)) {
    return res.status(400).json({ code: "INVALID_MOTORCYCLE_BRAND" })
  }
  if ((body.is_active !== undefined && typeof body.is_active !== "boolean") ||
      (body.sort_order !== undefined && !Number.isInteger(body.sort_order))) {
    return res.status(400).json({ code: "INVALID_MOTORCYCLE_BRAND" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  if ((await service.listMotorcycleBrands({ slug: body.slug }, { take: 1 })).length) {
    return res.status(409).json({ code: "MOTORCYCLE_BRAND_SLUG_EXISTS" })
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
        is_active: body.is_active !== false,
      },
    },
  })
  res.status(201).json({ brand })
}
