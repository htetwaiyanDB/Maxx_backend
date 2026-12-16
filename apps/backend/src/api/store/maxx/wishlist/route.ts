import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { requireCustomerId } from "../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { updateMaxxWishlistWorkflow } from "../../../../workflows/maxx/update-wishlist"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    return res.status(400).json({ code: "INVALID_PAGINATION" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const [items, count] = await service.listAndCountWishlistItems(
    { customer_id: customerId },
    { take: limit, skip: offset, select: ["product_id"], order: { created_at: "DESC" } }
  )
  res.json({ product_ids: items.map((item) => item.product_id), count, limit, offset })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const productId = (req.body as { product_id?: unknown } | undefined)?.product_id
  if (typeof productId !== "string" || !/^prod_[A-Za-z0-9]+$/.test(productId)) {
    return res.status(400).json({ code: "INVALID_PRODUCT_ID" })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({ entity: "product", fields: ["id"], filters: { id: productId } })
  if (!data.length) return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })
  await updateMaxxWishlistWorkflow(req.scope).run({ input: { customer_id: customerId, product_id: productId, action: "add" } })
  res.status(201).json({ product_id: productId, saved: true })
}
