import { model } from "@medusajs/framework/utils"

const MotorcycleBrand = model.define("motorcycle_brand", {
  id: model.id().primaryKey(),
  name: model.text(),
  name_my: model.text().nullable(),
  name_en: model.text().nullable(),
  slug: model.text().unique(),
  is_active: model.boolean().default(true),
  sort_order: model.number().default(0),
})

export default MotorcycleBrand
