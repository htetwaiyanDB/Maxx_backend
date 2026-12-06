import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"

/**
 * Stock is held against the MaxX order instead of a Medusa cart because MaxX
 * orders are the thing staff work with; the external id is what lets every
 * later release (cancel, expiry, payment failure) find its own rows again
 * without a second table.
 */
export const MAXX_RESERVATION_SOURCE = "maxx-checkout"
export const DEFAULT_RESERVATION_TTL_MINUTES = 60

export type MaxxReservationLine = { variant_id: string | null; quantity: number; cart_item_id?: string | null }

type VariantInventoryRow = {
  id: string
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  inventory_items?: Array<{ inventory_item_id?: string | null; required_quantity?: number | string | null }> | null
}

export function isStockReservationEnabled(): boolean {
  return process.env.STOCK_RESERVATION_ENABLED === "true"
}

/** How long an unpaid order keeps its stock. Unset/blank falls back to an hour. */
export function reservationTtlMinutes(): number {
  const configured = Number(process.env.STOCK_RESERVATION_TTL_MINUTES ?? DEFAULT_RESERVATION_TTL_MINUTES)
  if (!Number.isFinite(configured) || configured <= 0) return DEFAULT_RESERVATION_TTL_MINUTES
  return Math.floor(configured)
}

export function computeReservationExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + reservationTtlMinutes() * 60 * 1000)
}

async function resolveLocationId(container: MedusaContainer): Promise<string> {
  const configured = process.env.MAXX_STOCK_LOCATION_ID?.trim()
  if (configured) return configured

  const stockLocation = container.resolve(Modules.STOCK_LOCATION)
  const locations = await stockLocation.listStockLocations({}, { take: 1, select: ["id"] })
  if (!locations.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_STOCK_LOCATION_NOT_CONFIGURED")
  }
  return locations[0].id
}

async function loadVariantInventory(container: MedusaContainer, variantIds: string[]) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "manage_inventory",
      "allow_backorder",
      "inventory_items.inventory_item_id",
      "inventory_items.required_quantity",
    ],
    filters: { id: variantIds },
  })
  return data as VariantInventoryRow[]
}

/**
 * Reserves the order's lines at the configured stock location.
 *
 * Variants that do not manage inventory (services, made-to-order parts) are
 * skipped, matching how Medusa's own inventory confirmation treats them. A
 * variant that *does* manage inventory but has no inventory item is a data
 * error and fails loudly: silently shipping unreserved stock is worse than
 * blocking one checkout.
 */
export async function reserveCheckoutStock(
  container: MedusaContainer,
  input: { order_id: string; lines: MaxxReservationLine[]; sales_channel_id?: string | null }
): Promise<{ reservation_ids: string[]; skipped_variant_ids: string[] }> {
  const variantIds = [
    ...new Set(input.lines.map((line) => line.variant_id).filter((id): id is string => Boolean(id))),
  ]
  if (!variantIds.length) return { reservation_ids: [], skipped_variant_ids: [] }

  const inventory = container.resolve(Modules.INVENTORY)
  const [locationId, variants] = await Promise.all([
    resolveLocationId(container),
    loadVariantInventory(container, variantIds),
  ])

  const variantById = new Map(variants.map((variant) => [variant.id, variant]))
  const skipped: string[] = []
  const rows: Array<{
    inventory_item_id: string
    location_id: string
    quantity: number
    allow_backorder: boolean
    external_id: string
    created_by: string
    description: string
    metadata: Record<string, unknown>
  }> = []

  for (const line of input.lines) {
    if (!line.variant_id) continue
    const variant = variantById.get(line.variant_id)
    if (!variant) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "MAXX_VARIANT_NOT_FOUND")
    }
    const inventoryItems = (variant.inventory_items ?? []).filter((entry) => entry.inventory_item_id)
    if (!variant.manage_inventory) {
      skipped.push(variant.id)
      continue
    }
    if (!inventoryItems.length) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_VARIANT_MISSING_INVENTORY_ITEM")
    }

    // A variant can be backed by more than one inventory item (bundle parts).
    for (const inventoryItem of inventoryItems) {
      const required = Number(inventoryItem.required_quantity ?? 1)
      const quantity = Number(line.quantity) * (Number.isFinite(required) && required > 0 ? required : 1)
      if (!Number.isFinite(quantity) || quantity <= 0) continue
      rows.push({
        inventory_item_id: inventoryItem.inventory_item_id as string,
        location_id: locationId,
        quantity,
        allow_backorder: Boolean(variant.allow_backorder),
        external_id: input.order_id,
        created_by: MAXX_RESERVATION_SOURCE,
        description: `MaxX order ${input.order_id}`,
        metadata: {
          maxx_order_id: input.order_id,
          variant_id: variant.id,
          cart_item_id: line.cart_item_id ?? null,
          sales_channel_id: input.sales_channel_id ?? null,
        },
      })
    }
  }

  if (!rows.length) return { reservation_ids: [], skipped_variant_ids: skipped }

  const created = await inventory.createReservationItems(rows)
  return {
    reservation_ids: created.map((reservation) => reservation.id),
    skipped_variant_ids: skipped,
  }
}

/**
 * Deletes every reservation created for an order. Called on cancellation, on
 * expiry and when order creation itself rolls back, so the same stock is never
 * held twice.
 */
export async function releaseOrderStockReservations(
  container: MedusaContainer,
  orderId: string
): Promise<{ released: number; reservation_ids: string[] }> {
  const inventory = container.resolve(Modules.INVENTORY)
  // `external_id` is not a supported list filter, so the rows are narrowed by the
  // `created_by` marker this module writes and then by the order id in metadata.
  const ids: string[] = []
  const pageSize = 500
  for (let skip = 0; ; skip += pageSize) {
    const reservations = await inventory.listReservationItems(
      { created_by: MAXX_RESERVATION_SOURCE },
      { take: pageSize, skip, order: { id: "ASC" } }
    )
    for (const reservation of reservations) {
      const metadata = reservation.metadata as Record<string, unknown> | null
      if (metadata?.maxx_order_id === orderId) ids.push(reservation.id)
    }
    if (reservations.length < pageSize) break
  }
  if (!ids.length) return { released: 0, reservation_ids: [] }
  await inventory.deleteReservationItems(ids)
  return { released: ids.length, reservation_ids: ids }
}
