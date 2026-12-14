import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"

type Input = { role_id: string; permission_ids: string[] }

const updateRolePermissionsStep = createStep("update-role-permissions", async (input: Input, { container }) => {
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  const [role] = await service.listRoles({ id: input.role_id }, { take: 1 })
  if (!role) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Role not found")
  if (role.slug === "super-admin") throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Super admin permissions cannot be reduced")
  const desiredIds = [...new Set(input.permission_ids)]
  const permissions = desiredIds.length ? await service.listPermissions({ id: desiredIds }, { take: desiredIds.length }) : []
  if (permissions.length !== desiredIds.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown permission ID")
  const grants = []
  for (let skip = 0; ; skip += 200) {
    const page = await service.listRolePermissions({ role_id: role.id }, { take: 200, skip })
    grants.push(...page)
    if (page.length < 200) break
  }
  const removed = grants.filter((grant) => !desiredIds.includes(grant.permission_id))
  const currentIds = new Set(grants.map((grant) => grant.permission_id))
  const added = desiredIds.filter((id) => !currentIds.has(id))
  if (removed.length) await service.deleteRolePermissions(removed.map((grant) => grant.id))
  try {
    if (added.length) await service.createRolePermissions(added.map((permission_id) => ({ role_id: role.id, permission_id })))
  } catch (error) {
    if (removed.length) await service.createRolePermissions(removed.map((grant) => ({ role_id: role.id, permission_id: grant.permission_id })))
    throw error
  }
  return new StepResponse({ role_id: role.id, permission_ids: desiredIds }, { role_id: role.id, removed: removed.map((grant) => grant.permission_id), added })
}, async (state, { container }) => {
  if (!state) return
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  if (state.added.length) {
    const grants = await service.listRolePermissions({ role_id: state.role_id, permission_id: state.added }, { take: state.added.length })
    await service.deleteRolePermissions(grants.map((grant) => grant.id))
  }
  if (state.removed.length) await service.createRolePermissions(state.removed.map((permission_id) => ({ role_id: state.role_id, permission_id })))
})

export const updateRolePermissionsWorkflow = createWorkflow("update-role-permissions", (input: Input) => new WorkflowResponse(updateRolePermissionsStep(input)))
