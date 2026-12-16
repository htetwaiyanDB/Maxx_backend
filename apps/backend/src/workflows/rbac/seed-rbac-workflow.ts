import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"
import { adminFeaturePermissions } from "../../modules/rbac/admin-permissions"

const defaults = [
  ["orders:read", "orders", "read"],
  ["orders:write", "orders", "write"],
  ["products:read", "products", "read"],
  ["products:write", "products", "write"],
  ["reports:read", "reports", "read"],
  ["rbac:manage", "rbac", "manage"],
  ["maxx-payment:verify", "maxx-payment", "verify"],
  ["maxx-order:edit", "maxx-order", "edit"],
  ["maxx-order:dispatch", "maxx-order", "dispatch"],
  ["maxx-refund:resolve", "maxx-refund", "resolve"],
] as const

const seedStep = createStep(
  "seed",
  async (_: undefined, { container }) => {
    const service = container.resolve(RBAC_MODULE) as RbacModuleService
    const permissionIds: string[] = []
    for (const [code, resource, action] of defaults) {
      const [existing] = await service.listPermissions({ code }, { take: 1 })
      const permission = existing ?? await service.createPermissions({ code, resource, action })
      permissionIds.push(permission.id)
    }
    for (const definition of adminFeaturePermissions) {
      if (defaults.some(([code]) => code === definition.code)) continue
      const [existing] = await service.listPermissions({ code: definition.code }, { take: 1 })
      if (!existing) await service.createPermissions(definition)
    }
    const roles: { slug: string; name: string; codes: string[] }[] = [
      { slug: "super-admin", name: "Super Admin", codes: defaults.map(([code]) => code) },
      { slug: "admin", name: "Admin", codes: ["orders:read", "orders:write", "products:read", "products:write", "reports:read", "maxx-payment:verify", "maxx-order:edit", "maxx-order:dispatch", "maxx-refund:resolve"] },
      { slug: "manager", name: "Manager", codes: ["orders:read", "orders:write", "products:read", "products:write", "maxx-payment:verify", "maxx-order:edit", "maxx-order:dispatch", "maxx-refund:resolve"] },
      { slug: "staff", name: "Staff", codes: ["orders:read", "products:read"] },
    ]
    const codesToIds = new Map<string, string>(defaults.map(([code], index) => [code, permissionIds[index]]))
    let superAdminId = ""
    for (const definition of roles) {
      const [existingRole] = await service.listRoles({ slug: definition.slug }, { take: 1 })
      const role = existingRole ?? await service.createRoles({ name: definition.name, slug: definition.slug, is_active: true })
      if (definition.slug === "super-admin") {
        superAdminId = role.id
        if (!role.is_active) await service.updateRoles({ id: role.id, is_active: true })
      }
      const desiredIds = definition.codes.map((code) => codesToIds.get(code)!)
      const existingGrants = await service.listRolePermissions({ role_id: role.id, permission_id: desiredIds }, { take: desiredIds.length })
      const granted = new Set(existingGrants.map((grant) => grant.permission_id))
      const missing = desiredIds.filter((id) => !granted.has(id))
      if (missing.length) await service.createRolePermissions(missing.map((permission_id) => ({ role_id: role.id, permission_id })))
    }
    return new StepResponse({ role_id: superAdminId, permission_ids: permissionIds })
  }
)

export const seedRbacWorkflow = createWorkflow(
  "seed-rbac",
  () => new WorkflowResponse(seedStep())
)
