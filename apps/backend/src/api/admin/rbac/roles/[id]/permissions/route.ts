import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { z } from "@medusajs/framework/zod"
import { updateRolePermissionsWorkflow } from "../../../../../../workflows/rbac/update-role-permissions-workflow"
import type { updateRolePermissionsSchema } from "../../../validators"

export async function POST(req: MedusaRequest<z.infer<typeof updateRolePermissionsSchema>>, res: MedusaResponse) {
  const { result } = await updateRolePermissionsWorkflow(req.scope).run({
    input: { role_id: req.params.id, permission_ids: req.validatedBody.permission_ids },
  })
  res.json(result)
}
