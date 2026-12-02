/**
 * Facts about the demo catalogue created by `scripts/seed-motorcycle-parts.ts`
 * that more than one place has to agree on.
 *
 * The seed writes `metadata.demo_seed`, so a product can be recognised as demo
 * data long after it was created - that is what keeps repairs (photos, starting
 * stock) away from products the shop added itself.
 */

/** `metadata.demo_seed` value the demo seed stamps on every product it creates. */
export const DEMO_SEED_KEY = "maxx-motorcycle-parts-v1"

/**
 * Units a demo variant is stocked with when it has never had an inventory level.
 *
 * A variant that manages inventory but has no level anywhere is not sellable:
 * the store API reports 0 and the storefront paints the card as sold out. The
 * demo catalogue is meant to be browsable, so it is stocked once, and only when
 * there is no level to respect. Real products are never restocked this way -
 * their stock belongs to the shop.
 */
export const DEMO_STOCK_QUANTITY = 20

/**
 * Product photos committed under `apps/backend/static` (and there served at
 * `/static/<file>` by nginx or the dev static handler), keyed by product handle.
 *
 * A product without a photo shows the storefront's "no image" placeholder, which
 * is what the demo catalogue looked like before these files were attached. The
 * upload names are the ones the admin gave them, so the exact files the shop
 * already published are reused instead of copies.
 */
export const DEMO_PRODUCT_PHOTOS: Record<string, string[]> = {
  "mx-moto-helmet-full-face-helmet-road-pro": ["1795682291696-photo1.jpg"],
  "mx-moto-helmet-open-face-helmet-city-classic": ["1795682544216-photo5.jpg"],
  "mx-moto-helmet-dual-sport-helmet-trail-x": ["1795682643696-photo8.jpg"],
}

export type ChannelLocationLink = {
  sales_channel_id: string
  stock_location_id: string
}

/** True when a product's `metadata` carries the demo seed marker. */
export function isDemoSeededProduct(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") {
    return false
  }

  return (metadata as Record<string, unknown>).demo_seed === DEMO_SEED_KEY
}

/** Absolute photo URLs for a product handle, resolved against the static mount. */
export function demoPhotosFor(
  handle: string | null | undefined,
  staticFilesUrl: string
): string[] {
  return staticFileUrls(handle ? DEMO_PRODUCT_PHOTOS[handle] ?? [] : [], staticFilesUrl)
}

/** `staticFilesUrl` plus each file name, with exactly one slash between them. */
export function staticFileUrls(files: string[], staticFilesUrl: string): string[] {
  const base = staticFilesUrl.replace(/\/+$/, "")

  return files.map((file) => `${base}/${file.replace(/^\/+/, "")}`)
}

/**
 * Every sales channel/stock location pair that is not linked yet.
 *
 * The store API prices availability from the stock locations of the sales
 * channel the publishable key belongs to, so an unlinked location is invisible
 * to the storefront no matter how much stock it holds.
 */
export function missingChannelLocationLinks(
  salesChannelIds: string[],
  stockLocationIds: string[],
  existing: ChannelLocationLink[]
): ChannelLocationLink[] {
  const linked = new Set(
    existing.map((link) => `${link.sales_channel_id}|${link.stock_location_id}`)
  )
  const missing: ChannelLocationLink[] = []

  for (const sales_channel_id of salesChannelIds) {
    for (const stock_location_id of stockLocationIds) {
      if (!linked.has(`${sales_channel_id}|${stock_location_id}`)) {
        missing.push({ sales_channel_id, stock_location_id })
      }
    }
  }

  return missing
}
