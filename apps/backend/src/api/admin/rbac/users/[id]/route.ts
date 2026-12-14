import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { z } from "@medusajs/framework/zod"
import { removeUserAccountWorkflow, updateUsersWorkflow } from "@medusajs/medusa/core-flows"
import { RBAC_MODULE } from "../../../../../modules/rbac"
import type RbacModuleService from "../../../../../modules/rbac/service"
import { roleIdsForUser, userIdsForRole } from "../../../../../modules/rbac/user-roles"
import type { updateAdminUserSchema } from "../../validators"

export async function POST(req: MedusaRequest<z.infer<typeof updateAdminUserSchema>>, res: MedusaResponse) {
  const { id } = req.params
  const userService = req.scope.resolve(Modules.USER)
  const [existing] = await userService.listUsers({ id }, { take: 1 })
  if (!existing) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Admin user not found")
  const { result } = await updateUsersWorkflow(req.scope).run({
    input: { updates: [{ id, ...req.validatedBody }] },
  })
  res.json({ user: result[0] })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const auth = (req as AuthenticatedMedusaRequest).auth_context
  if (auth.actor_id === id) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You cannot delete your own account")
  const userService = req.scope.resolve(Modules.USER)
  const [existing] = await userService.listUsers({ id }, { take: 1 })
  if (!existing) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Admin user not found")
  const roleIds = await roleIdsForUser(req.scope, id)
  if (roleIds.length) {
    const rbacService = req.scope.resolve(RBAC_MODULE) as RbacModuleService
    const roles = await rbacService.listRoles({ id: roleIds }, { take: roleIds.length })
    const superAdmin = roles.find((role) => role.slug === "super-admin")
    if (superAdmin) {
      const assignedUsers = await userIdsForRole(req.scope, superAdmin.id)
      if (assignedUsers.length <= 1) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cannot delete the last super admin")
    }
  }
  await removeUserAccountWorkflow(req.scope).run({
    input: { userId: id, granting_actor_id: auth.actor_id, granting_actor: auth.actor_type },
  })
  res.json({ id, object: "user", deleted: true })
}
