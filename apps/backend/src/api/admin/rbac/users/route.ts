import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { z } from "@medusajs/framework/zod"
import { createAdminUserWorkflow } from "../../../../workflows/rbac/create-admin-user-workflow"
import { deleteOrphanAuthIdentityWorkflow } from "../../../../workflows/rbac/delete-orphan-auth-identity-workflow"
import type { createAdminUserSchema } from "../validators"

export async function POST(req: MedusaRequest<z.infer<typeof createAdminUserSchema>>, res: MedusaResponse) {
  const { email, password, role_id } = req.validatedBody
  const auth = req.scope.resolve(Modules.AUTH)
  const registration = await auth.register("emailpass", { body: { email, password } })
  if (!registration.success || !registration.authIdentity?.id) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, registration.error || "Could not register user")
  }
  const authIdentityId = registration.authIdentity.id
  let user
  try {
    const result = await createAdminUserWorkflow(req.scope).run({
      input: { email, role_id, auth_identity_id: authIdentityId },
    })
    user = result.result
  } catch (error) {
    try {
      await deleteOrphanAuthIdentityWorkflow(req.scope).run({ input: { id: authIdentityId } })
    } catch (cleanupError) {
      console.error("Failed to remove orphan auth identity", cleanupError)
    }
    throw error
  }
  res.status(201).json({ user })
}
