import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../modules/maxx"
import type MaxxModuleService from "../modules/maxx/service"
import { createMaxxCatalogRecordWorkflow } from "../workflows/maxx/create-catalog-record"

type ApprovedBrand = {
  name: string
  slug: string
  name_my?: string
  name_en?: string
  sort_order?: number
}

function readApprovedBrands(file: string): ApprovedBrand[] {
  const document = JSON.parse(readFileSync(resolve(file), "utf8")) as unknown
  if (!document || typeof document !== "object" || Array.isArray(document) || !("brands" in document)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Expected a JSON object with a brands array")
  }
  const brands = (document as { brands: unknown }).brands
  if (!Array.isArray(brands) || !brands.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Approved brands array must not be empty")
  }
  const slugs = new Set<string>()
  for (const brand of brands) {
    if (!brand || typeof brand !== "object" || Array.isArray(brand)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Every brand must be an object")
    }
    const row = brand as Record<string, unknown>
    if (typeof row.name !== "string" || !row.name.trim() || typeof row.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Every brand needs a name and lowercase hyphenated slug")
    }
    if (slugs.has(row.slug)) throw new MedusaError(MedusaError.Types.INVALID_DATA, `Duplicate slug: ${row.slug}`)
    slugs.add(row.slug)
    if ((row.name_my !== undefined && typeof row.name_my !== "string") ||
        (row.name_en !== undefined && typeof row.name_en !== "string") ||
        (row.sort_order !== undefined && !Number.isInteger(row.sort_order))) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid optional fields for ${row.slug}`)
    }
  }
  return brands as ApprovedBrand[]
}

export default async function seedMotorcycleBrands({ container }: ExecArgs) {
  const file = process.env.MAXX_MOTORCYCLE_BRANDS_FILE
  if (!file) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Set MAXX_MOTORCYCLE_BRANDS_FILE to a reviewed JSON list")
  const approved = readApprovedBrands(file)
  const service = container.resolve(MAXX_MODULE) as MaxxModuleService
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  let created = 0
  let existing = 0

  for (const brand of approved) {
    const rows = await service.listMotorcycleBrands({ slug: brand.slug }, { take: 1 })
    if (rows.length) {
      existing++
      continue
    }
    await createMaxxCatalogRecordWorkflow(container).run({
      input: {
        kind: "brand",
        data: {
          name: brand.name.trim(),
          slug: brand.slug,
          name_my: brand.name_my?.trim() || null,
          name_en: brand.name_en?.trim() || null,
          sort_order: brand.sort_order ?? 0,
          is_active: true,
        },
      },
    })
    created++
  }
  logger.info(`Motorcycle brands: created ${created}, already present ${existing}. Existing inactive brands were not changed.`)
}
