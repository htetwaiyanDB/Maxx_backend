import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../modules/maxx"
import { manageMaxxMerchandisingWorkflow, type MerchandisingKind } from "../../../workflows/maxx/manage-merchandising"
import { requireStaff } from "./helpers"

const methods = {
  voucher: "listAndCountVouchers",
  tier: "listAndCountQuantityPriceTiers",
  attribute: "listAndCountProductAttributeDefinitions",
  transport: "listAndCountTransportGates",
} as const

function pagination(req: MedusaRequest) {
  const limit = Number(req.query.limit ?? 30)
  const offset = Number(req.query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) return null
  return { limit, offset }
}

const string = (value: unknown, max = 200) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max
const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value)
const positiveInteger = (value: unknown) => Number.isInteger(value) && Number(value) > 0
const optionalInteger = (value: unknown) => value === null || positiveInteger(value)
const optionalDate = (value: unknown) => value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)))
const optionalIds = (value: unknown) => value === null || (Array.isArray(value) && value.length <= 100 && value.every((id) => string(id, 100)))

function validate(kind: MerchandisingKind, body: Record<string, unknown>, create: boolean): Record<string, unknown> | null {
  const allowed: Record<MerchandisingKind, Record<string, (value: unknown) => boolean>> = {
    voucher: {
      code: (v) => string(v, 100) && /^[A-Z0-9_-]+$/.test(v as string),
      discount_type: (v) => v === "fixed" || v === "percentage",
      discount_value: (v) => finite(v) && Number(v) > 0,
      starts_at: optionalDate,
      ends_at: optionalDate,
      minimum_order_mmk: (v) => finite(v) && Number(v) >= 0,
      total_usage_limit: optionalInteger,
      per_customer_usage_limit: optionalInteger,
      eligible_product_ids: optionalIds,
      eligible_category_ids: optionalIds,
      is_active: (v) => typeof v === "boolean",
    },
    tier: {
      product_id: (v) => v === null || string(v, 100),
      variant_id: (v) => string(v, 100),
      min_qty: positiveInteger,
      max_qty: optionalInteger,
      tier_price_mmk: (v) => finite(v) && Number(v) > 0,
      currency_code: (v) => v === "mmk",
      calculation_scope: (v) => v === "per_variant",
      is_active: (v) => typeof v === "boolean",
    },
    attribute: {
      key: (v) => string(v, 100) && /^[a-z][a-z0-9_]*$/.test(v as string),
      label_my: (v) => string(v, 200),
      label_en: (v) => v === null || string(v, 200),
      field_type: (v) => ["text", "number", "boolean"].includes(String(v)),
      is_required: (v) => typeof v === "boolean",
      is_visible: (v) => typeof v === "boolean",
      sort_order: (v) => Number.isInteger(v),
    },
    transport: {
      code: (v) => string(v, 100) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v as string),
      company_name: (v) => string(v, 200),
      gate_name: (v) => string(v, 200),
      region: (v) => string(v, 120),
      township: (v) => v === null || string(v, 120),
      contact_phone: (v) => v === null || string(v, 50),
      is_active: (v) => typeof v === "boolean",
    },
  }
  const required: Record<MerchandisingKind, string[]> = {
    voucher: ["code", "discount_type", "discount_value"],
    tier: ["variant_id", "min_qty", "tier_price_mmk"],
    attribute: ["key", "label_my"],
    transport: ["code", "company_name", "gate_name", "region"],
  }
  if (create && required[kind].some((key) => body[key] === undefined)) return null
  if (!Object.keys(body).length || Object.entries(body).some(([key, value]) => !allowed[kind][key]?.(value))) return null
  if (kind === "voucher" && body.discount_type === "percentage" && Number(body.discount_value) > 100) return null
  if (kind === "tier" && body.max_qty != null && body.min_qty != null && Number(body.max_qty) < Number(body.min_qty)) return null
  if (kind === "voucher" && body.starts_at && body.ends_at && new Date(body.starts_at as string) >= new Date(body.ends_at as string)) return null
  return body
}

export async function listMerchandising(req: MedusaRequest, res: MedusaResponse, kind: MerchandisingKind) {
  if (!requireStaff(req, res)) return
  const page = pagination(req)
  if (!page) return res.status(400).json({ code: "INVALID_PAGINATION" })
  const service = req.scope.resolve(MAXX_MODULE) as unknown as Record<string, (...args: any[]) => Promise<any>>
  const [items, count] = await service[methods[kind]]({}, { take: page.limit, skip: page.offset, order: { created_at: "DESC" } })
  res.json({ items, count, limit: page.limit, offset: page.offset })
}

export async function mutateMerchandising(req: MedusaRequest, res: MedusaResponse, kind: MerchandisingKind, id?: string) {
  if (!requireStaff(req, res)) return
  const data = validate(kind, (req.body ?? {}) as Record<string, unknown>, !id)
  if (!data) return res.status(400).json({ code: "INVALID_MERCHANDISING_DATA" })
  const { result } = await manageMaxxMerchandisingWorkflow(req.scope).run({ input: { kind, id, data } })
  res.status(id ? 200 : 201).json({ item: result })
}
