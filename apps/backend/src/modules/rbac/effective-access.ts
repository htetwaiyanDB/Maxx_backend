import type { MedusaContainer } from "@medusajs/framework/types"
import { RBAC_MODULE } from "."
import type RbacModuleService from "./service"
import { roleIdsForUser } from "./user-roles"

export async function effectiveAccessForUser(container: MedusaContainer, userId: string) {
  const roleIds = await roleIdsForUser(container, userId)
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  const roles = roleIds.length
    ? (await service.listRoles({ id: roleIds }, { take: roleIds.length })).filter((role) => role.is_active)
    : []
  const isSuperAdmin = roles.some((role) => role.slug === "super-admin")
  const permissions = isSuperAdmin ? [] : await service.permissionCodesForRoles(roles.map((role) => role.id))
  if (permissions.includes("rbac:manage") && !permissions.includes("users:read")) permissions.push("users:read")
  return { roles, isSuperAdmin, permissions }
}
