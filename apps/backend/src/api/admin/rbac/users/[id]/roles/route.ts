import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { z } from "@medusajs/framework/zod"
import { assignUserRolesWorkflow } from "../../../../../../workflows/rbac/assign-user-roles-workflow"
import type { assignUserRolesSchema } from "../../../validators"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { RBAC_MODULE } from "../../../../../../modules/rbac"
import type RbacModuleService from "../../../../../../modules/rbac/service"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "user",
    fields: ["id", "custom_rbac_roles.id"],
    filters: { id: req.params.id },
  })
  if (!data[0]) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Admin user not found")
  const ids = ((data[0] as { custom_rbac_roles?: { id: string }[] }).custom_rbac_roles ?? []).map((role) => role.id)
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const roles = ids.length ? await service.listRoles({ id: ids }, { take: ids.length }) : []
  res.json({ user_id: req.params.id, roles })
}

export async function POST(req: MedusaRequest<z.infer<typeof assignUserRolesSchema>>, res: MedusaResponse) {
  const { result } = await assignUserRolesWorkflow(req.scope).run({
    input: { user_id: req.params.id, role_ids: req.validatedBody.role_ids },
  })
  res.json(result)
}
