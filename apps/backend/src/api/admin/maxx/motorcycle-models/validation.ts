export type MotorcycleModelChanges = {
  brand_id?: string
  name?: string
  name_my?: string | null
  name_en?: string | null
  model_year?: number | null
  trim?: string | null
  variant?: string | null
  is_active?: boolean
}

const textFields = ["name_my", "name_en", "trim", "variant"] as const
const allowedFields = ["brand_id", "name", "model_year", "is_active", ...textFields]

export function parseModelChanges(body: unknown): MotorcycleModelChanges | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  const input = body as Record<string, unknown>
  if (!Object.keys(input).length || Object.keys(input).some((key) => !allowedFields.includes(key as typeof allowedFields[number]))) return null

  const changes: MotorcycleModelChanges = {}
  if ("brand_id" in input) {
    if (typeof input.brand_id !== "string" || !input.brand_id.trim()) return null
    changes.brand_id = input.brand_id.trim()
  }
  if ("name" in input) {
    if (typeof input.name !== "string" || !input.name.trim()) return null
    changes.name = input.name.trim()
  }
  for (const key of textFields) {
    if (key in input) {
      if (input[key] !== null && typeof input[key] !== "string") return null
      changes[key] = typeof input[key] === "string" ? input[key].trim() || null : null
    }
  }
  if ("model_year" in input) {
    if (input.model_year !== null && (!Number.isInteger(input.model_year) || Number(input.model_year) < 1 || Number(input.model_year) > 9999)) return null
    changes.model_year = input.model_year as number | null
  }
  if ("is_active" in input) {
    if (typeof input.is_active !== "boolean") return null
    changes.is_active = input.is_active
  }
  return changes
}
