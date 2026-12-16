import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requireCustomerId } from "../../../../../lib/request-auth"
import { updateMaxxWishlistWorkflow } from "../../../../../workflows/maxx/update-wishlist"

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })
  const productId = req.params.product_id
  if (!/^prod_[A-Za-z0-9]+$/.test(productId)) return res.status(400).json({ code: "INVALID_PRODUCT_ID" })
  await updateMaxxWishlistWorkflow(req.scope).run({ input: { customer_id: customerId, product_id: productId, action: "remove" } })
  res.json({ product_id: productId, saved: false })
}
