import { model } from "@medusajs/framework/utils"
import Role from "./role"
import Permission from "./permission"

const RolePermission = model.define("custom_rbac_role_permission", {
  id: model.id().primaryKey(),
  role: model.belongsTo(() => Role, { mappedBy: "permissions" }),
  permission: model.belongsTo(() => Permission),
}).indexes([{ on: ["role_id", "permission_id"], unique: true, where: "deleted_at IS NULL" }])

export default RolePermission
