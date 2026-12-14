import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../modules/rbac"
import type RbacModuleService from "../../modules/rbac/service"

type Input = { user_id: string; role_ids: string[] }

const assignRolesStep = createStep(
  "assign-roles",
  async (input: Input, { container }) => {
    const service = container.resolve(RBAC_MODULE) as RbacModuleService
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const link = container.resolve(ContainerRegistrationKeys.LINK)
    const ids = [...new Set(input.role_ids)]
    const roles = ids.length ? await service.listRoles({ id: ids }, { take: ids.length }) : []
    if (roles.length !== ids.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown role ID")
    const { data: users } = await query.graph({
      entity: "user",
      fields: ["id", "custom_rbac_roles.id"],
      filters: { id: input.user_id },
    })
    const user = users[0]
    if (!user) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Admin user not found")
    const previousIds = ((user as { custom_rbac_roles?: { id: string }[] }).custom_rbac_roles ?? []).map((role) => role.id)
    const removed = previousIds.filter((id) => !ids.includes(id))
    const added = ids.filter((id) => !previousIds.includes(id))
    if (removed.length) {
      const removedRoles = await service.listRoles({ id: removed }, { take: removed.length })
      const superAdmin = removedRoles.find((role) => role.slug === "super-admin")
      if (superAdmin) {
        const { data: roleRows } = await query.graph({
          entity: "custom_rbac_role",
          fields: ["id", "users.id"],
          filters: { id: superAdmin.id },
        })
        const assignedUsers = (roleRows[0] as { users?: { id: string }[] } | undefined)?.users ?? []
        if (assignedUsers.length <= 1) {
          throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Cannot remove the last super admin")
        }
      }
    }
    if (removed.length) await link.dismiss(removed.map((custom_rbac_role_id) => ({ [Modules.USER]: { user_id: input.user_id }, [RBAC_MODULE]: { custom_rbac_role_id } })))
    try {
      if (added.length) await link.create(added.map((custom_rbac_role_id) => ({ [Modules.USER]: { user_id: input.user_id }, [RBAC_MODULE]: { custom_rbac_role_id } })))
    } catch (error) {
      if (removed.length) await link.create(removed.map((custom_rbac_role_id) => ({ [Modules.USER]: { user_id: input.user_id }, [RBAC_MODULE]: { custom_rbac_role_id } })))
      throw error
    }
    return new StepResponse({ user_id: input.user_id, role_ids: ids }, { user_id: input.user_id, removed, added })
  },
  async (state, { container }) => {
    if (!state) return
    const link = container.resolve(ContainerRegistrationKeys.LINK)
    if (state.added.length) await link.dismiss(state.added.map((custom_rbac_role_id) => ({ [Modules.USER]: { user_id: state.user_id }, [RBAC_MODULE]: { custom_rbac_role_id } })))
    if (state.removed.length) await link.create(state.removed.map((custom_rbac_role_id) => ({ [Modules.USER]: { user_id: state.user_id }, [RBAC_MODULE]: { custom_rbac_role_id } })))
  }
)

export const assignUserRolesWorkflow = createWorkflow(
  "assign-user-roles",
  (input: Input) => new WorkflowResponse(assignRolesStep(input))
)
