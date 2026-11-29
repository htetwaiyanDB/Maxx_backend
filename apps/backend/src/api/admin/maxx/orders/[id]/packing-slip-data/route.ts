import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { findOrder, requireStaff } from "../../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "DELIVERY")) return
  const { order } = await findOrder(req, req.params.id)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })
  res.json({
    order_id: order.display_id,
    created_at: order.created_at,
    customer_name: order.customer_name,
    delivery_preference: order.delivery_preference,
    delivery_details: order.delivery_details,
    items: order.items_snapshot,
    subtotal_mmk: order.subtotal_mmk,
    discount_mmk: order.discount_mmk,
    delivery_fee_mmk: order.delivery_fee_mmk,
    total_mmk: order.total_mmk,
    payment_status: order.payment_status,
  })
}
