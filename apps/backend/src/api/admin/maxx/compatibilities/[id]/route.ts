import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { requireStaff } from "../../helpers"
import { deleteMaxxCompatibilityWorkflow } from "../../../../../workflows/maxx/delete-compatibility"

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const id = req.params.id
  const service = req.scope.resolve(MAXX_MODULE)
  const [compatibility] = await service.listProductCompatibilities({ id }, { take: 1 })
  if (!compatibility) return res.status(404).json({ code: "COMPATIBILITY_NOT_FOUND" })
  await deleteMaxxCompatibilityWorkflow(req.scope).run({ input: id })
  res.status(200).json({ id, deleted: true })
}
