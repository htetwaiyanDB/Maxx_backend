import { createStep, createWorkflow, StepResponse, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { createUserAccountWorkflow } from "@medusajs/medusa/core-flows"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"
import { assignUserRolesWorkflow } from "./assign-user-roles-workflow"

type Input = { email: string; auth_identity_id: string; role_id: string; first_name?: string; last_name?: string }

const validateNewAdminStep = createStep(
  "validate-new-admin",
  async (input: Pick<Input, "email" | "role_id">, { container }) => {
    const service = container.resolve(RBAC_MODULE) as RbacModuleService
    const [role] = await service.listRoles({ id: input.role_id }, { take: 1 })
    if (!role?.is_active) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Select an active role")
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: users } = await query.graph({ entity: "user", fields: ["id"], filters: { email: input.email } })
    if (users.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Email already belongs to an admin user")
    return new StepResponse(undefined)
  }
)

// The password is deliberately absent from the workflow input. The route
// registers it with Medusa's emailpass provider before starting this workflow.
export const createAdminUserWorkflow = createWorkflow(
  "create-admin-user",
  (input: Input) => {
    validateNewAdminStep({ email: input.email, role_id: input.role_id })
    const user = createUserAccountWorkflow.runAsStep({
      input: { authIdentityId: input.auth_identity_id, userData: { email: input.email, first_name: input.first_name, last_name: input.last_name } },
    })
    const assignment = transform({ user, input }, ({ user, input }) => ({ user_id: user.id, role_ids: [input.role_id] }))
    assignUserRolesWorkflow.runAsStep({ input: assignment })
    return new WorkflowResponse(user)
  }
)
