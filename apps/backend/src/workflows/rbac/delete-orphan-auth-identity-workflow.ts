import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { deleteAuthIdentityStep } from "@medusajs/medusa/core-flows"

export const deleteOrphanAuthIdentityWorkflow = createWorkflow(
  "delete-orphan-auth-identity",
  (input: { id: string }) => new WorkflowResponse(deleteAuthIdentityStep(input))
)
