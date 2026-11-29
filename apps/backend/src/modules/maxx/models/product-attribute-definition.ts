import { model } from "@medusajs/framework/utils"

const ProductAttributeDefinition = model.define("product_attribute_definition", {
  id: model.id().primaryKey(),
  key: model.text().unique(),
  label_my: model.text(),
  label_en: model.text().nullable(),
  field_type: model.text().default("text"),
  is_required: model.boolean().default(false),
  is_visible: model.boolean().default(true),
  sort_order: model.number().default(0),
})

export default ProductAttributeDefinition
