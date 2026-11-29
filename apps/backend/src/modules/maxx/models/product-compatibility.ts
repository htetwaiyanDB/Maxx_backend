import { model } from "@medusajs/framework/utils"

const ProductCompatibility = model.define("product_compatibility", {
  id: model.id().primaryKey(),
  product_id: model.text(),
  variant_id: model.text().nullable(),
  brand_id: model.text(),
  model_id: model.text().nullable(),
  year_from: model.number().nullable(),
  year_to: model.number().nullable(),
  variant: model.text().nullable(),
  is_guaranteed: model.boolean().default(false),
})

export default ProductCompatibility
