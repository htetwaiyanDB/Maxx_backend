import { model } from "@medusajs/framework/utils"

const Voucher = model.define("maxx_voucher", {
  id: model.id().primaryKey(),
  code: model.text().unique(),
  discount_type: model.text(),
  discount_value: model.bigNumber(),
  starts_at: model.dateTime().nullable(),
  ends_at: model.dateTime().nullable(),
  minimum_order_mmk: model.bigNumber().default(0),
  total_usage_limit: model.number().nullable(),
  per_customer_usage_limit: model.number().nullable(),
  eligible_product_ids: model.json().nullable(),
  eligible_category_ids: model.json().nullable(),
  is_active: model.boolean().default(true),
})

export default Voucher
