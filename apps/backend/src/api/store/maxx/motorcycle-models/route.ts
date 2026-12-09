import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  motorcycleModelMatchesSearch,
  toMotorcycleModelView,
} from "../../../../lib/maxx-customer-view"
import { MAXX_MODULE } from "../../../../modules/maxx"

function readString(value: unknown): string {
  const raw = Array.isArray(value) ? value[value.length - 1] : value
  return typeof raw === "string" ? raw.trim() : ""
}

/** `undefined` when the caller did not ask; `null` when the value is not a boolean. */
function readBoolean(value: unknown): boolean | null | undefined {
  const raw = readString(value).toLowerCase()
  if (!raw) return undefined
  if (raw === "true") return true
  if (raw === "false") return false
  return null
}

/**
 * Brand -> model picker (B4). Only active models are returned unless the caller
 * asks for archived ones (`is_active=false`); `q` matches model names in either
 * script as well as the brand name.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const brandId = readString(req.query.brand_id)
  const search = readString(req.query.q)
  const activeFilter = readBoolean(req.query.is_active)
  if (activeFilter === null) return res.status(400).json({ code: "INVALID_MODEL_ACTIVE_FILTER" })

  const maxx = req.scope.resolve(MAXX_MODULE)
  const brands = brandId
    ? await maxx.listMotorcycleBrands({ id: brandId }, { take: 1 })
    : []
  if (brandId && !brands.length) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })

  const models = []
  const take = 100
  for (let skip = 0; ; skip += take) {
    const page = await maxx.listMotorcycleModels(
      {
        ...(brandId ? { brand_id: brandId } : {}),
        is_active: activeFilter ?? true,
      },
      { take, skip, order: { name: "ASC", model_year: "ASC", id: "ASC" } }
    )
    models.push(...page)
    if (page.length < take) break
  }

  // One lookup for the whole page instead of a query per model.
  const brandById = new Map<string, (typeof brands)[number]>()
  for (const brand of brands) brandById.set(brand.id, brand)
  const missingBrandIds = [...new Set(models.map((model) => model.brand_id))].filter(
    (id) => !brandById.has(id)
  )
  if (missingBrandIds.length) {
    const related = await maxx.listMotorcycleBrands({ id: missingBrandIds })
    for (const brand of related) brandById.set(brand.id, brand)
  }

  const views = models
    .filter((model) => activeFilter === false || brandById.get(model.brand_id)?.is_active === true)
    .filter((model) => motorcycleModelMatchesSearch(model, brandById.get(model.brand_id), search))
    .map((model) => toMotorcycleModelView(model, brandById.get(model.brand_id)))

  res.json({ models: views, count: views.length })
}
