import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"

export type CreateRoleInput = {
  name: string
  slug: string
  description?: string | null
  is_active?: boolean
  permission_ids: string[]
}

const createRoleStep = createStep(
  "create-role",
  async (input: CreateRoleInput, { container }) => {
    const service = container.resolve(RBAC_MODULE) as RbacModuleService
    const ids = [...new Set(input.permission_ids)]
    if (ids.length) {
      const permissions = await service.listPermissions({ id: ids }, { take: ids.length })
      if (permissions.length !== ids.length) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown permission ID")
      }
    }
    const role = await service.createRoles({
      name: input.name,
      slug: input.slug,
      description: input.description ?? null,
      is_active: input.is_active ?? true,
    })
    try {
      if (ids.length) {
        await service.createRolePermissions(ids.map((permission_id) => ({ role_id: role.id, permission_id })))
      }
    } catch (error) {
      await service.deleteRoles(role.id)
      throw error
    }
    return new StepResponse(role, role.id)
  },
  async (roleId, { container }) => {
    if (roleId) await (container.resolve(RBAC_MODULE) as RbacModuleService).deleteRoles(roleId)
  }
)

export const createRoleWorkflow = createWorkflow(
  "create-role",
  (input: CreateRoleInput) => new WorkflowResponse(createRoleStep(input))
)
