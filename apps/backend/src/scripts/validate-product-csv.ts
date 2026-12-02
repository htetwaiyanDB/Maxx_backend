/**
 * Explains why a product CSV import fails.
 *
 * The admin's "Product import" notification only says "Failed to import
 * products from file <name>": Medusa parses the CSV while the upload request is
 * still open (an unknown column, a bad number or an unknown region fails right
 * there), but the products themselves are created in a background step whose
 * error is only written to the server log. This script runs the same
 * normalization the admin import runs (`normalizeCsvStep`, the step behind
 * `importProductsAsChunksWorkflow`) and checks every reference the import would
 * make against this store's data, so the reason is printed here instead.
 *
 *   $env:MAXX_PRODUCT_CSV = "C:\path\maxx-moto-demo-products-with-photos.csv"
 *   npx medusa exec ./src/scripts/validate-product-csv.ts
 *
 * Nothing is written unless `MAXX_PRODUCT_CSV_APPLY=true` is set, in which case
 * the rows are handed to `batchProductsWorkflow` - the workflow the admin import
 * confirms - and a failing batch prints the error Medusa hides.
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  WorkflowResponse,
  createWorkflow,
} from "@medusajs/framework/workflows-sdk"
import {
  batchProductsWorkflow,
  normalizeCsvStep,
} from "@medusajs/medusa/core-flows"

/** Products per `batchProductsWorkflow` call when applying. */
const APPLY_BATCH_SIZE = 50

/** The subset of `AdminCreateProduct` / `AdminUpdateProduct` this script reads. */
type CsvProduct = {
  id?: string
  handle?: string
  title?: string
  status?: string
  thumbnail?: string
  shipping_profile_id?: string
  type_id?: string
  collection_id?: string
  sales_channels?: { id?: string }[]
  categories?: { id?: string }[]
  tags?: { id?: string }[]
  images?: { url?: string }[]
  variants?: { title?: string; sku?: string }[]
}

/**
 * Runs the admin import's own CSV normalization without writing anything. The
 * step only reads regions, so it is safe against a live store.
 */
export const validateProductCsvWorkflow = createWorkflow(
  "validate-product-csv",
  (input: { fileContent: string }) => {
    const normalized = normalizeCsvStep(input.fileContent)

    return new WorkflowResponse(normalized)
  }
)

/** Splits a list so one bad product does not hide the rest of the batch. */
function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = []

  for (let start = 0; start < items.length; start += size) {
    batches.push(items.slice(start, start + size))
  }

  return batches
}

function describeProduct(product: CsvProduct): string {
  const title = product.title ? ` "${product.title}"` : ""
  const variants = product.variants?.length ?? 0

  return `${product.handle ?? product.id}${title} (${variants} variant${variants === 1 ? "" : "s"})`
}

/**
 * Workflow failures reach us as plain objects (`{ message, type, ... }`) or as
 * errors whose real message sits on `cause`, so neither `String(error)` nor
 * `error.message` is enough on its own.
 */
function describeError(error: unknown, depth = 0): string {
  if (depth > 4 || error === undefined || error === null) {
    return ""
  }
  if (typeof error === "string") {
    return error
  }
  if (error instanceof Error) {
    const cause = describeError((error as { cause?: unknown }).cause, depth + 1)

    return cause && cause !== error.message ? `${error.message} (${cause})` : error.message
  }
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>
    const message = typeof record.message === "string" ? record.message : ""
    const cause = describeError(record.cause, depth + 1)
    if (message) {
      return cause && cause !== message ? `${message} (${cause})` : message
    }
    const stack = record.stack
    if (typeof stack === "string" && stack) {
      return stack.split("\n")[0]
    }
    try {
      return JSON.stringify(record).slice(0, 500)
    } catch {
      return "[unserializable error]"
    }
  }

  return String(error)
}

export default async function validateProductCsv({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const productService = container.resolve(Modules.PRODUCT)

  const csvPath = process.env.MAXX_PRODUCT_CSV
  if (!csvPath) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Set MAXX_PRODUCT_CSV to the file to check, for example " +
        "MAXX_PRODUCT_CSV=./products.csv npx medusa exec ./src/scripts/validate-product-csv.ts"
    )
  }

  const file = resolve(csvPath)
  const fileContent = readFileSync(file, "utf8").replace(/^\uFEFF/, "")

  logger.info(`Checking ${file}`)

  const { result } = await validateProductCsvWorkflow(container).run({
    input: { fileContent },
  })
  const toCreate = (result?.create ?? []) as unknown as CsvProduct[]
  const toUpdate = (result?.update ?? []) as unknown as CsvProduct[]

  const problems: string[] = []
  const warnings: string[] = []

  // Half the rows are creates and half are updates, decided only by whether the
  // row carries a "Product Id": a row without one can never update an existing
  // product, even when its handle is already taken.
  const handles = [...new Set(toCreate.map((product) => product.handle ?? ""))].filter(Boolean)
  const existingByHandle = new Map<string, { id: string; title: string }>()
  if (handles.length) {
    const existing = await productService.listProducts(
      { handle: handles },
      { select: ["id", "handle", "title"] }
    )
    for (const product of existing) {
      existingByHandle.set(product.handle as string, { id: product.id, title: product.title })
    }
  }
  for (const [handle, product] of existingByHandle) {
    problems.push(
      `handle already exists: "${handle}" is product ${product.id} "${product.title}". ` +
        "Rows without a \"Product Id\" are imported as new products and fail the unique handle index " +
        "(IDX_product_handle_unique), which fails the whole batch"
    )
  }

  // A "Product Id" that this store does not know (deleted product, a CSV from
  // another environment) fails the update half instead.
  const updateIds = [...new Set(toUpdate.map((product) => product.id ?? ""))].filter(Boolean)
  const unknownUpdateIds = new Set<string>()
  if (updateIds.length) {
    const found = await productService.listProducts(
      { id: updateIds },
      { select: ["id"] }
    )
    const foundIds = new Set(found.map((product) => product.id))
    for (const id of updateIds) {
      if (!foundIds.has(id)) {
        unknownUpdateIds.add(id)
        problems.push(
          `unknown product id: "${id}" does not exist in this store, so its rows cannot be updated`
        )
      }
    }
  }

  // Ids in the CSV are inserted as-is, so a name pasted where an id belongs
  // ("Default Sales Channel", "Helmets", ...) breaks the foreign key.
  const references = new Map<string, Map<string, string[]>>()
  const addReference = (entity: string, id: string | undefined, handle: string) => {
    if (!id) {
      return
    }
    const byId = references.get(entity) ?? new Map<string, string[]>()
    const handlesForId = byId.get(id) ?? []
    if (!handlesForId.includes(handle)) {
      handlesForId.push(handle)
    }
    byId.set(id, handlesForId)
    references.set(entity, byId)
  }

  for (const product of toCreate) {
    const handle = product.handle ?? product.title ?? "(product without handle)"
    for (const channel of product.sales_channels ?? []) {
      addReference("sales_channel", channel?.id, handle)
    }
    for (const category of product.categories ?? []) {
      addReference("product_category", category?.id, handle)
    }
    for (const tag of product.tags ?? []) {
      addReference("product_tag", tag?.id, handle)
    }
    addReference("shipping_profile", product.shipping_profile_id, handle)
    addReference("product_type", product.type_id, handle)
    addReference("product_collection", product.collection_id, handle)
  }

  const referenceColumns: Record<string, string> = {
    sales_channel: "Product Sales Channel 1",
    shipping_profile: "Shipping Profile Id",
    product_type: "Product Type Id",
    product_collection: "Product Collection Id",
    product_category: "Product Category 1",
    product_tag: "Product Tag 1",
  }

  for (const [entity, byId] of references) {
    const ids = [...byId.keys()]
    const { data } = await query.graph({
      entity,
      fields: ["id"],
      filters: { id: ids },
    })
    const foundIds = new Set(
      (data as unknown as { id: string }[]).map((row) => row.id)
    )
    for (const id of ids) {
      if (!foundIds.has(id)) {
        problems.push(
          `${entity} id not found: "${id}" in column "${referenceColumns[entity] ?? entity}" ` +
            `(used by ${byId.get(id)?.join(", ")}) - this column expects the id, not the name or handle`
        )
      }
    }
  }

  const variantCount = toCreate.reduce(
    (total, product) => total + (product.variants?.length ?? 0),
    0
  )
  const createRowsWithImages = toCreate.filter(
    (product) => (product.images?.length ?? 0) > 0 || !!product.thumbnail
  ).length

  logger.info(
    `Parsed ${toCreate.length} product(s) to create and ${toUpdate.length} to update ` +
      `(${variantCount} create variant(s), ${createRowsWithImages} create row(s) with photos)`
  )

  if (!toCreate.length && !toUpdate.length) {
    warnings.push("The file produced no products - every row was empty or skipped")
  }

  if (problems.length) {
    logger.error(`${problems.length} problem(s) block this import:`)
    problems.forEach((problem, index) => logger.error(`${index + 1}. ${problem}`))
    if (existingByHandle.size) {
      logger.warn(
        "To update those products instead of re-creating them, export the products " +
          "(Products -> Export) and edit that CSV: it carries the \"Product Id\" column, " +
          "and a row with a non-empty \"Product Id\" is imported as an update"
      )
    }
  } else {
    logger.info(
      "No blocking problem found: the rows parse and every id they reference exists in this store"
    )
  }
  warnings.forEach((warning) => logger.warn(warning))

  if (process.env.MAXX_PRODUCT_CSV_APPLY !== "true") {
    logger.info("Dry run - set MAXX_PRODUCT_CSV_APPLY=true to write these rows")
    return
  }

  // Rows already proven to fail are left out of the apply run, so the rest of
  // the file still imports and the failure is named instead of aborting a batch.
  const skippedCreates = toCreate.filter(
    (product) => !!product.handle && existingByHandle.has(product.handle)
  )
  const skippedUpdates = toUpdate.filter(
    (product) => !!product.id && unknownUpdateIds.has(product.id)
  )
  const creatable = toCreate.filter((product) => !skippedCreates.includes(product))
  const updatable = toUpdate.filter((product) => !skippedUpdates.includes(product))

  if (skippedCreates.length) {
    logger.warn(
      `Skipping ${skippedCreates.length} product(s) whose handle already exists: ` +
        skippedCreates.map(describeProduct).join("; ")
    )
  }
  if (skippedUpdates.length) {
    logger.warn(
      `Skipping ${skippedUpdates.length} row(s) for unknown product ids: ` +
        skippedUpdates.map(describeProduct).join("; ")
    )
  }

  // Creates and updates are applied separately so a failing create batch does
  // not take the updates with it, and the failing batch prints its own error.
  const batches = [
    ...chunk(creatable, APPLY_BATCH_SIZE).map((products) => ({
      create: products,
      update: [] as CsvProduct[],
    })),
    ...chunk(updatable, APPLY_BATCH_SIZE).map((products) => ({
      create: [] as CsvProduct[],
      update: products,
    })),
  ]

  let createdCount = 0
  let updatedCount = 0
  let failedBatches = 0

  for (const [index, batch] of batches.entries()) {
    const label = batch.create.length
      ? `${batch.create.length} create`
      : `${batch.update.length} update`
    try {
      const { result: applied } = await batchProductsWorkflow(container).run({
        input: { create: batch.create, update: batch.update } as never,
      })
      createdCount += applied?.created?.length ?? 0
      updatedCount += applied?.updated?.length ?? 0
      logger.info(`Batch ${index + 1}/${batches.length} (${label}): applied`)
    } catch (error) {
      failedBatches++
      const message = describeError(error)
      logger.error(`Batch ${index + 1}/${batches.length} (${label}) failed: ${message}`)
      logger.error(
        `Products in that batch: ${[...batch.create, ...batch.update]
          .map(describeProduct)
          .join("; ")}`
      )
    }
  }

  logger.info(
    `Finished: ${createdCount} created, ${updatedCount} updated, ${failedBatches} failed batch(es)`
  )
}
