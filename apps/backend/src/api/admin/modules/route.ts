import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaModule } from "@medusajs/framework/modules-sdk"

// The Admin dashboard only activates its permission-aware UI when it sees an
// RBAC module. The policy endpoint below supplies that UI from custom RBAC.
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  const keys = new Set(MedusaModule.getModuleKeys())
  keys.add("rbac")
  res.json({ modules: [...keys].map((key) => ({ key })) })
}
