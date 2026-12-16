import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../../modules/maxx"
import { requireStaff } from "../../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return

  const limit = Number(req.query.limit ?? 20)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
    return res.status(400).json({ code: "INVALID_PAGINATION" })
  }

  const service = req.scope.resolve(MAXX_MODULE)
  const [voucher] = await service.listVouchers({ id: req.params.id }, { take: 1, select: ["id", "code"] })
  if (!voucher) return res.status(404).json({ code: "VOUCHER_NOT_FOUND" })

  const [orders, count] = await service.listAndCountMaxxOrders(
    { voucher_code: voucher.code, payment_status: "paid" },
    { take: limit, skip: offset, select: ["id", "display_id", "customer_name", "created_at", "discount_mmk"], order: { created_at: "DESC", id: "DESC" } }
  )

  res.json({
    code: voucher.code,
    count,
    limit,
    offset,
    redemptions: orders.map((order) => ({
      order_id: order.id,
      order_number: order.display_id,
      customer_name: order.customer_name,
      order_created_at: order.created_at,
      discount_mmk: Number(order.discount_mmk),
    })),
  })
}
