import type { MedusaContainer } from "@medusajs/framework/types"
import { RBAC_MODULE } from "../modules/rbac"
import { adminFeaturePermissions, maxxOrderActionPermissions } from "../modules/rbac/admin-permissions"
import type RbacModuleService from "../modules/rbac/service"

// Preserve existing order editors' access when the four actions become separate grants.
// Administrators can then revoke each grant independently in Access Control.
export default async function seedMaxxOrderActionPermissions({ container }: { container: MedusaContainer }) {
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  const createdIds: string[] = []
  for (const definition of adminFeaturePermissions) {
    const [existing] = await service.listPermissions({ code: definition.code }, { take: 1 })
    if (existing) {
      if (maxxOrderActionPermissions.some((action) => action.code === definition.code)) createdIds.push(existing.id)
      continue
    }
    const created = await service.createPermissions(definition)
    if (maxxOrderActionPermissions.some((action) => action.code === definition.code)) createdIds.push(created.id)
  }

  const [oldGrant] = await service.listPermissions({ code: "orders:write" }, { take: 1 })
  if (!oldGrant) return
  const pageSize = 100
  for (let skip = 0; ; skip += pageSize) {
    const grants = await service.listRolePermissions(
      { permission_id: oldGrant.id },
      { take: pageSize, skip, select: ["role_id"] }
    )
    for (const grant of grants) {
      const existing = await service.listRolePermissions(
        { role_id: grant.role_id, permission_id: createdIds },
        { take: createdIds.length, select: ["permission_id"] }
      )
      const granted = new Set(existing.map((item) => item.permission_id))
      for (const permissionId of createdIds) {
        if (!granted.has(permissionId)) {
          await service.createRolePermissions({ role_id: grant.role_id, permission_id: permissionId })
        }
      }
    }
    if (grants.length < pageSize) break
  }
}
