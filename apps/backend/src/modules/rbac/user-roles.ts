import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "."

type UserRoleLink = { user_id: string; custom_rbac_role_id: string }

export async function roleIdsForUser(container: MedusaContainer, userId: string): Promise<string[]> {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const rows = await link.list({
    [Modules.USER]: { user_id: userId },
    [RBAC_MODULE]: { custom_rbac_role_id: { $ne: null } },
  }) as UserRoleLink[]
  return [...new Set(rows.map((row) => row.custom_rbac_role_id))]
}

export async function userIdsForRole(container: MedusaContainer, roleId: string): Promise<string[]> {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const rows = await link.list({
    [Modules.USER]: { user_id: { $ne: null } },
    [RBAC_MODULE]: { custom_rbac_role_id: roleId },
  }) as UserRoleLink[]
  return [...new Set(rows.map((row) => row.user_id))]
}
