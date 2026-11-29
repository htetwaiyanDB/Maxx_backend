import { model } from "@medusajs/framework/utils"

const MotorcycleModel = model.define("motorcycle_model", {
  id: model.id().primaryKey(),
  brand_id: model.text(),
  name: model.text(),
  name_my: model.text().nullable(),
  name_en: model.text().nullable(),
  model_year: model.number().nullable(),
  trim: model.text().nullable(),
  variant: model.text().nullable(),
  metadata: model.json().nullable(),
  is_active: model.boolean().default(true),
})

export default MotorcycleModel
