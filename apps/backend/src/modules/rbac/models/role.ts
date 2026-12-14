import { model } from "@medusajs/framework/utils"
import RolePermission from "./role-permission"

const Role = model.define("custom_rbac_role", {
  id: model.id().primaryKey(),
  name: model.text(),
  slug: model.text().unique(),
  description: model.text().nullable(),
  is_active: model.boolean().default(true),
  permissions: model.hasMany(() => RolePermission, { mappedBy: "role" }),
}).cascades({ delete: ["permissions"] })

export default Role
