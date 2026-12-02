/**
 * Attaches the product photos that ship with the backend to the demo catalogue.
 *
 * The storefront renders `thumbnail` and `images` exactly as the store API
 * returns them, so a product without either shows the "no image" placeholder -
 * which is what the whole demo catalogue looked like: the photos sat under
 * `apps/backend/static`, but nothing ever wrote them onto a product.
 *
 * Only products that carry the demo seed marker and have no `thumbnail` yet are
 * touched, so photos the shop uploaded itself are never replaced. The URL is
 * built from the public origin resolution in `lib/public-file-url.ts` - the same
 * value the file provider bakes into new uploads - and the script stays inert
 * when no public origin can be resolved (development), because a loopback URL in
 * the catalogue would not open anywhere else.
 *
 * Runs once, on the next `medusa db:migrate` that ships this file.
 */
import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import { demoPhotosFor, isDemoSeededProduct } from "../lib/demo-catalog"
import { isLoopbackUrl, resolveStaticFilesUrl } from "../lib/public-file-url"

/** Products read per round trip. */
const PAGE_SIZE = 200

type ProductRow = {
  id: string
  handle?: string | null
  thumbnail?: string | null
  metadata?: Record<string, unknown> | null
}

export default async function demoProductMedia({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  // `medusa db:migrate` runs without NODE_ENV, so the production answer is asked
  // for explicitly: an unresolved origin must never be written into the catalog.
  const staticFilesUrl = resolveStaticFilesUrl({
    ...process.env,
    NODE_ENV: "production",
  })

  if (isLoopbackUrl(staticFilesUrl)) {
    // Development, or a deployment whose public origin could not be resolved:
    // there is no address the storefront could load the photos from.
    return
  }

  const candidates: ProductRow[] = []
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const { data } = await query.graph({
      entity: "product",
      fields: ["id", "handle", "thumbnail", "metadata"],
      pagination: { take: PAGE_SIZE, skip },
    })

    const batch = (data ?? []) as ProductRow[]
    for (const product of batch) {
      if (!product.thumbnail && isDemoSeededProduct(product.metadata)) {
        candidates.push(product)
      }
    }

    if (batch.length < PAGE_SIZE) {
      break
    }
  }

  const updates: {
    id: string
    thumbnail: string
    images: { url: string }[]
  }[] = []
  for (const product of candidates) {
    const urls = demoPhotosFor(product.handle, staticFilesUrl)

    if (!urls.length) {
      continue
    }

    updates.push({
      id: product.id,
      thumbnail: urls[0],
      images: urls.map((url) => ({ url })),
    })
  }

  if (!updates.length) {
    return
  }

  // The update workflow writes the thumbnail column and creates the image rows
  // the admin Media section lists; a product without images loses nothing.
  await updateProductsWorkflow(container).run({ input: { products: updates } })
  logger.info(
    `Attached photos to ${updates.length} demo product(s) from ${staticFilesUrl}.`
  )
}
