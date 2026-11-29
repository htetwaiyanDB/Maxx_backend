import { model } from "@medusajs/framework/utils"

const ProductAttributeValue = model.define("product_attribute_value", {
  id: model.id().primaryKey(),
  product_id: model.text(),
  definition_id: model.text(),
  value_my: model.text().nullable(),
  value_en: model.text().nullable(),
  value: model.json().nullable(),
})

export default ProductAttributeValue
