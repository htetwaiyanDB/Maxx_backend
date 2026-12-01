import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { toCompatibilityView } from "../../../../lib/maxx-customer-view"
import { MAXX_MODULE } from "../../../../modules/maxx"

const MAX_COMPATIBILITIES = 500

function readString(value: unknown): string {
  const raw = Array.isArray(value) ? value[value.length - 1] : value
  return typeof raw === "string" ? raw.trim() : ""
}

/**
 * Product fitment (B5).
 *
 * `product_id` answers "which motorcycles does this product fit" (the product
 * page and the brand finder both need it), while `model_id`/`brand_id` answer
 * "which products fit my motorcycle". Each row is joined with the brand and model
 * name and carries the verification label of requirement F7, so a device cannot
 * show an unchecked fitment as confirmed.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const productId = readString(req.query.product_id)
  const variantId = readString(req.query.variant_id)
  const modelId = readString(req.query.model_id)
  const brandId = readString(req.query.brand_id)

  if (!productId && !variantId && !modelId && !brandId) {
    return res.status(400).json({
      code: "MODEL_OR_BRAND_REQUIRED",
      message: "product_id, variant_id, model_id or brand_id is required",
    })
  }

  const maxx = req.scope.resolve(MAXX_MODULE)
  const compatibilities = await maxx.listProductCompatibilities(
    {
      ...(productId ? { product_id: productId } : {}),
      ...(variantId ? { variant_id: variantId } : {}),
      ...(modelId ? { model_id: modelId } : {}),
      ...(brandId ? { brand_id: brandId } : {}),
    },
    { take: MAX_COMPATIBILITIES }
  )

  const brandIds = [...new Set(compatibilities.map((row) => row.brand_id))].filter(Boolean)
  const modelIds = [...new Set(compatibilities.map((row) => row.model_id))].filter(
    (id): id is string => Boolean(id)
  )
  const brands = brandIds.length ? await maxx.listMotorcycleBrands({ id: brandIds }) : []
  const models = modelIds.length ? await maxx.listMotorcycleModels({ id: modelIds }) : []

  const brandById = new Map<string, (typeof brands)[number]>()
  for (const brand of brands) brandById.set(brand.id, brand)
  const modelById = new Map<string, (typeof models)[number]>()
  for (const model of models) modelById.set(model.id, model)

  const views = compatibilities
    .map((row) =>
      toCompatibilityView(
        row,
        brandById.get(row.brand_id),
        row.model_id ? modelById.get(row.model_id) : undefined
      )
    )
    // Confirmed fitments first, then a stable brand/model/year order so the list
    // does not reshuffle between requests.
    .sort(
      (left, right) =>
        Number(right.is_guaranteed) - Number(left.is_guaranteed) ||
        (left.brand_name ?? "").localeCompare(right.brand_name ?? "") ||
        (left.model_name ?? "").localeCompare(right.model_name ?? "") ||
        (left.year_from ?? 0) - (right.year_from ?? 0)
    )

  res.json({ compatibilities: views, count: views.length })
}

