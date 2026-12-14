import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../../../modules/rbac"
import type RbacModuleService from "../../../../modules/rbac/service"
import { roleIdsByUser } from "../../../../modules/rbac/user-roles"
import type { z } from "@medusajs/framework/zod"
import { createAdminUserWorkflow } from "../../../../workflows/rbac/create-admin-user-workflow"
import { deleteOrphanAuthIdentityWorkflow } from "../../../../workflows/rbac/delete-orphan-auth-identity-workflow"
import { listRbacUsersSchema, type createAdminUserSchema } from "../validators"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = listRbacUsersSchema.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: "Invalid pagination" })
  const { limit, offset, q } = parsed.data
  const userService = req.scope.resolve(Modules.USER)
  const [users, count] = await userService.listAndCountUsers(q ? { q } : {}, { take: limit, skip: offset, order: { email: "ASC" } })
  const linkedRoleIds = await roleIdsByUser(req.scope, users.map((user) => user.id))
  const uniqueRoleIds = [...new Set([...linkedRoleIds.values()].flat())]
  const rbacService = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const roles = uniqueRoleIds.length ? await rbacService.listRoles({ id: uniqueRoleIds }, { take: uniqueRoleIds.length }) : []
  const roleById = new Map(roles.map((role) => [role.id, { id: role.id, name: role.name, slug: role.slug, is_active: role.is_active }]))
  res.json({
    users: users.map((user) => ({
      id: user.id,
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      created_at: user.created_at,
      updated_at: user.updated_at,
      roles: (linkedRoleIds.get(user.id) ?? []).map((id) => roleById.get(id)).filter((role) => role !== undefined).sort((a, b) => a.name.localeCompare(b.name)),
    })),
    count,
    limit,
    offset,
  })
}

export async function POST(req: MedusaRequest<z.infer<typeof createAdminUserSchema>>, res: MedusaResponse) {
  const { email, password, role_id, first_name, last_name } = req.validatedBody
  const auth = req.scope.resolve(Modules.AUTH)
  const registration = await auth.register("emailpass", { body: { email, password } })
  if (!registration.success || !registration.authIdentity?.id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, registration.error || "Could not register user")
  }
  const authIdentityId = registration.authIdentity.id
  let user
  try {
    const result = await createAdminUserWorkflow(req.scope).run({
      input: { email, role_id, first_name, last_name, auth_identity_id: authIdentityId },
    })
    user = result.result
  } catch (error) {
    try {
      await deleteOrphanAuthIdentityWorkflow(req.scope).run({ input: { id: authIdentityId } })
    } catch (cleanupError) {
      console.error("Failed to remove orphan auth identity", cleanupError)
    }
    throw error
  }
  res.status(201).json({ user })
}
