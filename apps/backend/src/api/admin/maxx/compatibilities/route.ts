import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"
import { createMaxxCatalogRecordWorkflow } from "../../../../workflows/maxx/create-catalog-record"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const filters: Record<string, string> = {}
  for (const key of ["product_id", "variant_id", "brand_id", "model_id"] as const) {
    if (typeof req.query[key] === "string") filters[key] = req.query[key] as string
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const compatibilities = await service.listProductCompatibilities(filters)
  res.json({ compatibilities })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const body = (req.body ?? {}) as Record<string, unknown>
  if (typeof body.product_id !== "string" || typeof body.brand_id !== "string") {
    return res.status(400).json({ code: "PRODUCT_AND_BRAND_REQUIRED" })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const productResult = await query.graph({ entity: "product", fields: ["id"], filters: { id: body.product_id } })
  const service = req.scope.resolve(MAXX_MODULE)
  const products = productResult.data as Array<{ id: string }>
  if (!products.length) return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })
  if (typeof body.variant_id === "string") {
    const variantsResult = await query.graph({
      entity: "product_variant",
      fields: ["id", "product.id"],
      filters: { id: body.variant_id },
    })
    const variants = variantsResult.data as Array<{ id: string; product?: { id: string } }>
    if (!variants.length) return res.status(404).json({ code: "PRODUCT_VARIANT_NOT_FOUND" })
    if (variants[0].product?.id !== body.product_id) return res.status(400).json({ code: "VARIANT_DOES_NOT_BELONG_TO_PRODUCT" })
  }
  const brands = await service.listMotorcycleBrands({ id: body.brand_id }, { take: 1 })
  if (!brands[0]) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  if (typeof body.model_id === "string") {
    const models = await service.listMotorcycleModels({ id: body.model_id, brand_id: body.brand_id }, { take: 1 })
    if (!models[0]) return res.status(400).json({ code: "MODEL_DOES_NOT_BELONG_TO_BRAND" })
  }
  if (body.year_from !== undefined && (!Number.isInteger(body.year_from) || Number(body.year_from) < 1900)) {
    return res.status(400).json({ code: "INVALID_YEAR_FROM" })
  }
  if (body.year_to !== undefined && (!Number.isInteger(body.year_to) || Number(body.year_to) < 1900 || Number(body.year_to) < Number(body.year_from ?? body.year_to))) {
    return res.status(400).json({ code: "INVALID_YEAR_TO" })
  }
  const { result: compatibility } = await createMaxxCatalogRecordWorkflow(req.scope).run({
    input: {
      kind: "compatibility",
      data: {
        product_id: body.product_id,
        variant_id: typeof body.variant_id === "string" ? body.variant_id : null,
        brand_id: body.brand_id,
        model_id: typeof body.model_id === "string" ? body.model_id : null,
        year_from: body.year_from ?? null,
        year_to: body.year_to ?? null,
        variant: typeof body.variant === "string" ? body.variant : null,
        is_guaranteed: body.is_guaranteed === true,
      },
    },
  })
  res.status(201).json({ compatibility })
}
