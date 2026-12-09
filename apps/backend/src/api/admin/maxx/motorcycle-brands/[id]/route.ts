import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../../modules/maxx"
import { updateMotorcycleBrandWorkflow, type MotorcycleBrandChanges } from "../../../../../workflows/maxx/update-motorcycle-brand"
import { requireStaff } from "../../helpers"

function changesFromBody(body: unknown): MotorcycleBrandChanges | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  const input = body as Record<string, unknown>
  const allowed = ["name", "name_my", "name_en", "slug", "sort_order", "is_active"]
  if (!Object.keys(input).length || Object.keys(input).some((key) => !allowed.includes(key))) return null
  const changes: MotorcycleBrandChanges = {}
  if ("name" in input) {
    if (typeof input.name !== "string" || !input.name.trim()) return null
    changes.name = input.name.trim()
  }
  for (const key of ["name_my", "name_en"] as const) {
    if (key in input) {
      if (input[key] !== null && typeof input[key] !== "string") return null
      changes[key] = typeof input[key] === "string" ? input[key].trim() || null : null
    }
  }
  if ("slug" in input) {
    if (typeof input.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug)) return null
    changes.slug = input.slug
  }
  if ("sort_order" in input) {
    if (!Number.isInteger(input.sort_order)) return null
    changes.sort_order = input.sort_order as number
  }
  if ("is_active" in input) {
    if (typeof input.is_active !== "boolean") return null
    changes.is_active = input.is_active
  }
  return changes
}

export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const id = req.params.id
  const service = req.scope.resolve(MAXX_MODULE)
  const [current] = await service.listMotorcycleBrands({ id }, { take: 1 })
  if (!current) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  const changes = changesFromBody(req.body)
  if (!changes) return res.status(400).json({ code: "INVALID_MOTORCYCLE_BRAND" })
  if (changes.slug && changes.slug !== current.slug) {
    const [duplicate] = await service.listMotorcycleBrands({ slug: changes.slug }, { take: 1 })
    if (duplicate) return res.status(409).json({ code: "MOTORCYCLE_BRAND_SLUG_EXISTS" })
  }
  const { result: brand } = await updateMotorcycleBrandWorkflow(req.scope).run({ input: { id, changes } })
  res.json({ brand })
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res, "ADMIN")) return
  const id = req.params.id
  const service = req.scope.resolve(MAXX_MODULE)
  const [current] = await service.listMotorcycleBrands({ id }, { take: 1 })
  if (!current) return res.status(404).json({ code: "MOTORCYCLE_BRAND_NOT_FOUND" })
  if (current.is_active) {
    await updateMotorcycleBrandWorkflow(req.scope).run({ input: { id, changes: { is_active: false } } })
  }
  res.json({ id, is_active: false })
}
