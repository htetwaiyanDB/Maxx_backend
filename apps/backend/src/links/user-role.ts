import { defineLink } from "@medusajs/framework/utils"
import UserModule from "@medusajs/medusa/user"
import RbacModule from "../modules/rbac"

export default defineLink(
  { linkable: UserModule.linkable.user, isList: true, deleteCascade: true },
  { linkable: RbacModule.linkable.customRbacRole, isList: true, alias: "custom_rbac_roles" },
  { database: { table: "custom_rbac_user_role" } }
)
