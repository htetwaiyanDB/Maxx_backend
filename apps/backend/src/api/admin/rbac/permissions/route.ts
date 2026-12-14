import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { RBAC_MODULE } from "../../../../modules/rbac"
import type RbacModuleService from "../../../../modules/rbac/service"
import { listRbacSchema } from "../validators"
import { createPermissionWorkflow } from "../../../../workflows/rbac/create-permission-workflow"
import type { z } from "@medusajs/framework/zod"
import type { createPermissionSchema } from "../validators"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = listRbacSchema.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: "Invalid pagination" })
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const { limit, offset } = parsed.data
  const [permissions, count] = await service.listAndCountPermissions({}, { take: limit, skip: offset, order: { code: "ASC" } })
  res.json({ permissions, count, limit, offset })
}

export async function POST(req: MedusaRequest<z.infer<typeof createPermissionSchema>>, res: MedusaResponse) {
  const service = req.scope.resolve(RBAC_MODULE) as RbacModuleService
  const [existing] = await service.listPermissions({ code: req.validatedBody.code }, { take: 1 })
  if (existing) return res.status(409).json({ message: "Permission code already exists" })
  const { result: permission } = await createPermissionWorkflow(req.scope).run({ input: req.validatedBody })
  res.status(201).json({ permission })
}
