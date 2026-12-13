import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { requireStaff } from "../../../helpers"

const FIELDS = ["product_brand", "name_my", "name_en"] as const

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const body = (req.body ?? {}) as Record<string, unknown>
  if (!Object.keys(body).length || Object.keys(body).some((key) =>
    ![...FIELDS, "search_keywords"].includes(key as typeof FIELDS[number])
  )) return res.status(400).json({ code: "INVALID_CATALOG_METADATA" })
  for (const field of FIELDS) {
    const value = body[field]
    if (value !== undefined && value !== null &&
      (typeof value !== "string" || !value.trim() || value.length > 120)) {
      return res.status(400).json({ code: "INVALID_CATALOG_METADATA" })
    }
  }
  if (body.search_keywords !== undefined &&
    (!Array.isArray(body.search_keywords) || body.search_keywords.length > 30 ||
      body.search_keywords.some((word) => typeof word !== "string" || !word.trim() || word.length > 80))) {
    return res.status(400).json({ code: "INVALID_CATALOG_METADATA" })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: req.params.id },
  })
  const product = data[0] as { id: string; metadata?: Record<string, unknown> | null } | undefined
  if (!product) return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })

  const metadata = { ...product.metadata }
  for (const field of FIELDS) {
    if (body[field] !== undefined) metadata[field] = body[field] === null ? null : (body[field] as string).trim()
  }
  if (body.search_keywords !== undefined) {
    metadata.search_keywords = (body.search_keywords as string[]).map((word) => word.trim())
  }
  await updateProductsWorkflow(req.scope).run({ input: { products: [{ id: product.id, metadata }] } })
  return res.json({ product_id: product.id, metadata: {
    product_brand: metadata.product_brand ?? null,
    name_my: metadata.name_my ?? null,
    name_en: metadata.name_en ?? null,
    search_keywords: metadata.search_keywords ?? [],
  } })
}
