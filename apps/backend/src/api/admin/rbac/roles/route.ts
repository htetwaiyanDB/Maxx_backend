import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RBAC_MODULE } from "../../../../modules/rbac"
import type RbacModuleService from "../../../../modules/rbac/service"
import { createRoleWorkflow } from "../../../../workflows/rbac/create-role-workflow"
import type { z } from "@medusajs/framework/zod"
import { listRbacSchema, type createRoleSchema } from "../validators"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = listRbacSchema.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: "Invalid pagination" })
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const { limit, offset } = parsed.data
  const [roles, count] = await service.listAndCountRoles({}, { take: limit, skip: offset, relations: ["permissions", "permissions.permission"], order: { name: "ASC" } })
  res.json({ roles, count, limit, offset })
}

export async function POST(req: MedusaRequest<z.infer<typeof createRoleSchema>>, res: MedusaResponse) {
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const [duplicate] = await service.listRoles({ slug: req.validatedBody.slug }, { take: 1 })
  if (duplicate) return res.status(409).json({ message: "Role slug already exists" })
  const { result: role } = await createRoleWorkflow(req.scope).run({ input: req.validatedBody })
  res.status(201).json({ role })
}
