import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { requireStaff } from "../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const body = (req.body ?? {}) as Record<string, unknown>
  if (typeof body.product_id !== "string" || typeof body.is_universal !== "boolean") {
    return res.status(400).json({ code: "PRODUCT_AND_UNIVERSAL_REQUIRED" })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: body.product_id },
  })
  const product = data[0] as { id: string; metadata?: Record<string, unknown> } | undefined
  if (!product) return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })
  await updateProductsWorkflow(req.scope).run({
    input: {
      products: [{
        id: product.id,
        metadata: { ...product.metadata, is_universal: body.is_universal },
      }],
    },
  })
  res.json({ product_id: product.id, is_universal: body.is_universal })
}
