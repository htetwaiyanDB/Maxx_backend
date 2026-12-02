/**
 * Makes the stock that already exists in the warehouses visible to the store.
 *
 * `GET /store/products?...+variants.inventory_quantity` does not report what is
 * in the warehouse: it reports what the sales channel owning the publishable key
 * can sell. Medusa sums the `available_quantity` of the inventory levels whose
 * stock location is linked to that sales channel, so a location that was never
 * linked - or a variant that was never given a level - reads as 0. The frontend
 * renders 0 as "sold out" and disables Add to cart, which is what the storefront
 * showed while the catalog under it had stock.
 *
 * Two repairs, both idempotent:
 *
 * 1. Every stock location is linked to every sales channel. A single-channel shop
 *    means every warehouse should sell on that channel; nothing is unlinked, so
 *    a location that was linked on purpose keeps its link.
 * 2. A demo variant that has no inventory level anywhere gets the demo starting
 *    quantity, so the demo catalogue is browsable instead of sold out. Variants
 *    that already have a level are never touched - out of stock stays out of
 *    stock - and real products are only reported, because their stock is the
 *    shop's decision (Admin -> Inventory).
 *
 * Runs once, on the next `medusa db:migrate` that ships this file (Medusa records
 * completed migration scripts).
 */
import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  ChannelLocationLink,
  DEMO_STOCK_QUANTITY,
  isDemoSeededProduct,
  missingChannelLocationLinks,
} from "../lib/demo-catalog"
import {
  resolveActiveStockLocation,
  StockLocationRef,
} from "../lib/stock-location-move"

/** Rows read per round trip; a catalog page is a few hundred variants. */
const PAGE_SIZE = 200

type VariantInventoryRow = {
  variant_id: string
  inventory_item_id: string
  variant?: {
    manage_inventory?: boolean | null
    product?: {
      title?: string | null
      metadata?: Record<string, unknown> | null
    } | null
  } | null
  inventory?: { location_levels?: { location_id?: string | null }[] | null } | null
}

export default async function salesChannelStock({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const [
    { data: salesChannels },
    { data: stockLocations },
    { data: existingLinks },
  ] = await Promise.all([
    query.graph({ entity: "sales_channel", fields: ["id", "name"] }),
    query.graph({ entity: "stock_location", fields: ["id", "name"] }),
    query.graph({
      entity: "sales_channel_locations",
      fields: ["sales_channel_id", "stock_location_id"],
    }),
  ])

  const salesChannelIds = (salesChannels ?? []).map((channel) => channel.id)
  const stockLocationIds = (stockLocations ?? []).map((location) => location.id)

  // Demo starting stock belongs where the shop actually ships from, not wherever
  // the database happens to list first - the seed's "European Warehouse" is the
  // oldest row, and `move-stock-to-active-location.ts` empties it on purpose.
  const demoLocationId =
    resolveActiveStockLocation((stockLocations ?? []) as StockLocationRef[], {
      configuredId: process.env.MAXX_STOCK_LOCATION_ID,
      preferredName: process.env.MAXX_ACTIVE_STOCK_LOCATION,
    })?.id ?? stockLocationIds[0]

  if (!salesChannelIds.length || !stockLocationIds.length) {
    logger.warn(
      "No sales channel or stock location to link yet, skipping the stock visibility check."
    )
    return
  }

  const missing = missingChannelLocationLinks(
    salesChannelIds,
    stockLocationIds,
    (existingLinks ?? []) as ChannelLocationLink[]
  )

  // Grouped per location: one workflow run covers every channel of that location.
  const channelsByLocation = new Map<string, string[]>()
  for (const link of missing) {
    const channels = channelsByLocation.get(link.stock_location_id) ?? []
    channels.push(link.sales_channel_id)
    channelsByLocation.set(link.stock_location_id, channels)
  }

  for (const [stockLocationId, channelIds] of channelsByLocation) {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: stockLocationId, add: channelIds },
    })
  }

  if (missing.length) {
    logger.info(
      `Linked ${missing.length} stock location/sales channel pair(s); the store now reports stock from every warehouse.`
    )
  }

  const rows: VariantInventoryRow[] = []
  for (let skip = 0; ; skip += PAGE_SIZE) {
    const { data } = await query.graph({
      entity: "product_variant_inventory_items",
      fields: [
        "variant_id",
        "inventory_item_id",
        "variant.manage_inventory",
        "variant.product.title",
        "variant.product.metadata",
        "inventory.location_levels.location_id",
      ],
      pagination: { take: PAGE_SIZE, skip },
    })

    const batch = (data ?? []) as VariantInventoryRow[]
    rows.push(...batch)

    if (batch.length < PAGE_SIZE) {
      break
    }
  }

  // First row of every inventory item that has no level in any location.
  const unstocked = new Map<string, VariantInventoryRow>()
  for (const row of rows) {
    if (!row.inventory_item_id || (row.inventory?.location_levels ?? []).length) {
      continue
    }

    if (!unstocked.has(row.inventory_item_id)) {
      unstocked.set(row.inventory_item_id, row)
    }
  }

  const demoLevels: {
    inventory_item_id: string
    location_id: string
    stocked_quantity: number
  }[] = []
  let unstockedProducts = 0

  for (const [inventoryItemId, row] of unstocked) {
    if (row.variant?.manage_inventory === false) {
      // Not tracked: the storefront always treats it as sellable.
      continue
    }

    if (isDemoSeededProduct(row.variant?.product?.metadata)) {
      demoLevels.push({
        inventory_item_id: inventoryItemId,
        location_id: demoLocationId,
        stocked_quantity: DEMO_STOCK_QUANTITY,
      })
    } else {
      unstockedProducts += 1
    }
  }

  if (demoLevels.length) {
    await createInventoryLevelsWorkflow(container).run({
      input: { inventory_levels: demoLevels },
    })
    logger.info(
      `Stocked ${demoLevels.length} demo variant(s) with ${DEMO_STOCK_QUANTITY} unit(s) at ${demoLocationId}; adjust it in Admin -> Inventory.`
    )
  }

  if (unstockedProducts) {
    logger.warn(
      `${unstockedProducts} variant(s) have no stock level at all and will show as out of stock until stock is added in Admin -> Inventory.`
    )
  }
}

