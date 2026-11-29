import { model } from "@medusajs/framework/utils"

const AfterSalesCase = model.define("maxx_after_sales_case", {
  id: model.id().primaryKey(),
  order_id: model.text(),
  customer_id: model.text().nullable(),
  case_type: model.text(),
  status: model.text().default("open"),
  item_references: model.json().nullable(),
  notes: model.text().nullable(),
  photo_urls: model.json().nullable(),
  resolution: model.json().nullable(),
})

export default AfterSalesCase
