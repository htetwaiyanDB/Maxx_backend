import { model } from "@medusajs/framework/utils"

const Permission = model.define("custom_rbac_permission", {
  id: model.id().primaryKey(),
  code: model.text().unique(),
  resource: model.text(),
  action: model.text(),
  description: model.text().nullable(),
})

export default Permission
