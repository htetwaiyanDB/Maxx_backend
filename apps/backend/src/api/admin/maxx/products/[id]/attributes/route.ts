import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../../../../../modules/maxx"
import { upsertMaxxProductAttributeValueWorkflow } from "../../../../../../workflows/maxx/upsert-product-attribute-value"
import { requireStaff } from "../../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const service = req.scope.resolve(MAXX_MODULE)
  const [definitions, values] = await Promise.all([
    service.listProductAttributeDefinitions({}, { take: 100, order: { sort_order: "ASC" } }),
    service.listProductAttributeValues({ product_id: req.params.id }, { take: 100 }),
  ])
  res.json({ definitions, values })
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const body = (req.body ?? {}) as Record<string, unknown>
  const definitionId = body.definition_id
  const valueMy = body.value_my
  const valueEn = body.value_en
  if (typeof definitionId !== "string" || definitionId.length > 100 ||
      (valueMy !== null && typeof valueMy !== "string") || (valueEn !== null && typeof valueEn !== "string") ||
      (typeof valueMy === "string" && valueMy.length > 1000) || (typeof valueEn === "string" && valueEn.length > 1000)) {
    return res.status(400).json({ code: "INVALID_ATTRIBUTE_VALUE" })
  }
  const service = req.scope.resolve(MAXX_MODULE)
  const [definition] = await service.listProductAttributeDefinitions({ id: definitionId }, { take: 1 })
  if (!definition) return res.status(404).json({ code: "ATTRIBUTE_NOT_FOUND" })
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "product", fields: ["id"], filters: { id: req.params.id },
  })
  if (!data.length) return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })
  let raw: string | number | boolean | null = null
  const empty = !String(valueMy ?? "").trim() && !String(valueEn ?? "").trim()
  if (empty && definition.is_required) return res.status(400).json({ code: "ATTRIBUTE_VALUE_REQUIRED" })
  if (empty) {
    raw = null
  } else if (definition.field_type === "number") {
    if (typeof valueEn !== "string" || !valueEn.trim()) return res.status(400).json({ code: "INVALID_ATTRIBUTE_NUMBER" })
    raw = Number(valueEn)
    if (!Number.isFinite(raw)) return res.status(400).json({ code: "INVALID_ATTRIBUTE_NUMBER" })
  } else if (definition.field_type === "boolean") {
    if (valueEn !== "true" && valueEn !== "false") return res.status(400).json({ code: "INVALID_ATTRIBUTE_BOOLEAN" })
    raw = valueEn === "true"
  } else {
    raw = typeof valueEn === "string" && valueEn.trim() ? valueEn.trim() : null
  }
  const { result } = await upsertMaxxProductAttributeValueWorkflow(req.scope).run({
    input: { product_id: req.params.id, definition_id: definitionId,
      value_my: typeof valueMy === "string" ? valueMy.trim() || null : null,
      value_en: typeof valueEn === "string" ? valueEn.trim() || null : null,
      value: raw === null ? null : { raw } },
  })
  res.json({ value: result })
}
