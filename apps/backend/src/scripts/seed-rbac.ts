import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../modules/rbac"
import type RbacModuleService from "../modules/rbac/service"
import { assignUserRolesWorkflow } from "../workflows/rbac/assign-user-roles-workflow"
import { seedRbacWorkflow } from "../workflows/rbac/seed-rbac-workflow"

export default async function seedRbac({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const { result } = await seedRbacWorkflow(container).run({ input: undefined })
  logger.info(`RBAC defaults seeded. Super admin role: ${result.role_id}`)

  const targetEmail = process.env.RBAC_SUPER_ADMIN_EMAIL?.trim().toLowerCase()
  // An explicit email takes priority over the legacy first-user option.
  if (!targetEmail && process.env.RBAC_ASSIGN_FIRST_ADMIN !== "true") return

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: users } = await query.graph({
    entity: "user",
    fields: ["id", "email", "custom_rbac_roles.id"],
    ...(targetEmail ? { filters: { email: targetEmail } } : {}),
    pagination: { take: 1, order: { created_at: "ASC" } },
  })
  const first = users[0]
  if (!first) {
    if (targetEmail) throw new MedusaError(MedusaError.Types.NOT_FOUND, `RBAC seed: admin user ${targetEmail} was not found`)
    logger.warn("RBAC seed: no admin user exists; no role assigned")
    return
  }
  const current = ((first as { custom_rbac_roles?: { id: string }[] }).custom_rbac_roles ?? []).map((role) => role.id)
  if (!current.includes(result.role_id)) {
    await assignUserRolesWorkflow(container).run({
      input: { user_id: first.id, role_ids: [...current, result.role_id] },
    })
  }
  logger.info(`RBAC super admin assigned to user ${first.id}`)
}
