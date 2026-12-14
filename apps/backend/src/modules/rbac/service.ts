import { MedusaService } from "@medusajs/framework/utils"
import Role from "./models/role"
import Permission from "./models/permission"
import RolePermission from "./models/role-permission"

class RbacModuleService extends MedusaService({ Role, Permission, RolePermission }) {
  async permissionCodesForRoles(roleIds: string[]): Promise<string[]> {
    if (!roleIds.length) return []
    const codes = new Set<string>()
    const take = 200
    for (let skip = 0; ; skip += take) {
      const grants = await this.listRolePermissions(
        { role_id: roleIds },
        { relations: ["permission"], take, skip }
      )
      for (const grant of grants) codes.add(grant.permission.code)
      if (grants.length < take) break
    }
    return [...codes]
  }
}

export default RbacModuleService
