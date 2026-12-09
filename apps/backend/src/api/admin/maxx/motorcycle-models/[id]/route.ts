import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { updateMotorcycleModelWorkflow } from "../../../../../workflows/maxx/update-motorcycle-model"
import { requireStaff } from "../../helpers"
import { parseModelChanges } from "../validation"

export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const id = req.params.id
  const service = req.scope.resolve(MAXX_MODULE)
  const [current] = await service.listMotorcycleModels({ id }, { take: 1 })
  if (!current) return res.status(404).json({ code: "MOTORCYCLE_MODEL_NOT_FOUND" })

  const changes = parseModelChanges(req.body)
  if (!changes) return res.status(400).json({ code: "INVALID_MOTORCYCLE_MODEL" })
  if (changes.brand_id && changes.brand_id !== current.brand_id) {
    const [brand] = await service.listMotorcycleBrands({ id: changes.brand_id }, { take: 1 })
    if (!brand) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
    const [fitment] = await service.listProductCompatibilities({ model_id: id }, { take: 1 })
    if (fitment) return res.status(409).json({ code: "MOTORCYCLE_MODEL_HAS_COMPATIBILITIES" })
  }

  const { result: model } = await updateMotorcycleModelWorkflow(req.scope).run({ input: { id, changes } })
  res.json({ model })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const id = req.params.id
  const service = req.scope.resolve(MAXX_MODULE)
  const [current] = await service.listMotorcycleModels({ id }, { take: 1 })
  if (!current) return res.status(404).json({ code: "MOTORCYCLE_MODEL_NOT_FOUND" })
  if (current.is_active) {
    await updateMotorcycleModelWorkflow(req.scope).run({ input: { id, changes: { is_active: false } } })
  }
  res.json({ id, is_active: false })
}
