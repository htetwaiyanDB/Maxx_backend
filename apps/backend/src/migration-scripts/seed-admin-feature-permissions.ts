import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../modules/rbac"
import { adminFeaturePermissions } from "../modules/rbac/admin-permissions"
import type RbacModuleService from "../modules/rbac/service"

// A new migration script is needed because the original RBAC seed script has
// already run in production. It creates permissions without changing grants.
export default async function seedAdminFeaturePermissions({ container }: { container: MedusaContainer }) {
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  let created = 0
  for (const definition of adminFeaturePermissions) {
    const [existing] = await service.listPermissions({ code: definition.code }, { take: 1 })
    if (existing) continue
    await service.createPermissions(definition)
    created++
  }
  container.resolve(ContainerRegistrationKeys.LOGGER).info(`Created ${created} Admin feature permissions`)
}
