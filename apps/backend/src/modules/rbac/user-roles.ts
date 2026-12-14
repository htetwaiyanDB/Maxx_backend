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

export async function roleIdsByUser(container: MedusaContainer, userIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>(userIds.map((id) => [id, []]))
  if (!userIds.length) return result
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const rows = await link.list({
    [Modules.USER]: { user_id: userIds },
    [RBAC_MODULE]: { custom_rbac_role_id: { $ne: null } },
  }) as UserRoleLink[]
  for (const row of rows) result.get(row.user_id)?.push(row.custom_rbac_role_id)
  return result
}

export async function userIdsForRole(container: MedusaContainer, roleId: string): Promise<string[]> {
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const rows = await link.list({
    [Modules.USER]: { user_id: { $ne: null } },
    [RBAC_MODULE]: { custom_rbac_role_id: roleId },
  }) as UserRoleLink[]
  return [...new Set(rows.map((row) => row.user_id))]
}
