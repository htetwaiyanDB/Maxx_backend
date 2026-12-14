import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { assignUserRolesWorkflow } from "../workflows/rbac/assign-user-roles-workflow"
import { seedRbacWorkflow } from "../workflows/rbac/seed-rbac-workflow"

// This one-time migration grants the existing store owner access when RBAC
// guards first deploy. Medusa records completed migration scripts by file name.
const SUPER_ADMIN_EMAIL = "admin@winterarc.asia"

export default async function seedRbacSuperAdmin({ container }: { container: MedusaContainer }) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const { result } = await seedRbacWorkflow(container).run({ input: undefined })
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: users } = await query.graph({
    entity: "user",
    fields: ["id", "custom_rbac_roles.id"],
    filters: { email: SUPER_ADMIN_EMAIL },
  })
  const user = users[0]
  if (!user) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `RBAC bootstrap user ${SUPER_ADMIN_EMAIL} was not found`)
  }
  const currentRoles = ((user as { custom_rbac_roles?: { id: string }[] }).custom_rbac_roles ?? []).map((role) => role.id)
  if (!currentRoles.includes(result.role_id)) {
    await assignUserRolesWorkflow(container).run({
      input: { user_id: user.id, role_ids: [...currentRoles, result.role_id] },
    })
  }
  logger.info(`RBAC super-admin role assigned to ${SUPER_ADMIN_EMAIL}`)
}
