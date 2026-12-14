import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"

export type CreatePermissionInput = { code: string; resource: string; action: string; description?: string | null }

const createPermissionStep = createStep("create-permission", async (input: CreatePermissionInput, { container }) => {
  const service = container.resolve(RBAC_MODULE) as RbacModuleService
  const permission = await service.createPermissions({ ...input, description: input.description ?? null })
  return new StepResponse(permission, permission.id)
}, async (id, { container }) => {
  if (id) await (container.resolve(RBAC_MODULE) as RbacModuleService).deletePermissions(id)
})

export const createPermissionWorkflow = createWorkflow("create-permission", (input: CreatePermissionInput) => new WorkflowResponse(createPermissionStep(input)))
