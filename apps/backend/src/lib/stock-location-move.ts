/**
 * Moves the shop's warehouse stock onto the location it actually ships from.
 *
 * `initial-data-seed.ts` creates one "European Warehouse" and stocks it, so every
 * variant's inventory level pointed at that location - while the shop picks and
 * ships from its own location ("Yangon"). Medusa does not mind which location
 * holds the units as long as it is linked to the sales channel, but the admin
 * Inventory page and the staff do: stock sitting in a warehouse nobody picks
 * from is stock the shop keeps ordering again.
 *
 * The move is a level swap, per inventory item:
 *
 * 1. every level of another location hands its available units
 *    (`stocked_quantity - reserved_quantity`) to the target location;
 * 2. a level that still carries reservations keeps exactly those units - a
 *    reservation points at the level it was created on, and deleting the level
 *    under it would lose the hold - and a level with a delivery on its way keeps
 *    its `incoming_quantity`;
 * 3. the leftovers are deleted, so the old warehouse ends up empty instead of
 *    showing a column of 0-stock rows next to the real one.
 *
 * The target is `MAXX_STOCK_LOCATION_ID` when that is set and still exists,
 * otherwise the location whose name matches `MAXX_ACTIVE_STOCK_LOCATION`
 * (default "Yangon"). When neither resolves, nothing is touched: a shop that
 * runs `db:migrate` against another database must not have its warehouses
 * merged by accident.
 */
import { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  deleteInventoryLevelsWorkflow,
  updateInventoryLevelsWorkflow,
} from "@medusajs/medusa/core-flows"

/** Rows read per round trip. */
const PAGE_SIZE = 200

/** Levels written per workflow run. */
const WRITE_BATCH_SIZE = 100

/** Location name used when `MAXX_ACTIVE_STOCK_LOCATION` is not set. */
export const ACTIVE_STOCK_LOCATION_NAME = "Yangon"

export type StockLocationRef = {
  id: string
  name?: string | null
}

export type InventoryLevelRef = {
  id: string
  inventory_item_id: string
  location_id: string
  stocked_quantity?: number | null
  reserved_quantity?: number | null
  incoming_quantity?: number | null
}

/** A level to write: the target location, or a source level being emptied. */
export type LevelQuantity = {
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
}

export type StockMovePlan = {
  /** Items with no level at the target yet. */
  create: LevelQuantity[]
  /** Items already stocked at the target: the existing level is raised. */
  update: LevelQuantity[]
  /** Source levels holding reservations: only their available units leave. */
  clear: LevelQuantity[]
  /** Source levels with nothing left to keep. */
  remove: { id: string; location_id: string; inventory_item_id: string }[]
  /** Available units handed to the target. */
  movedUnits: number
}

export type StockMoveOutcome = {
  target: StockLocationRef
  sources: StockLocationRef[]
  plan: StockMovePlan
}

/** Quantities arrive as numbers, but stay tolerant of a null column. */
function quantityOf(value: number | null | undefined): number {
  const quantity = Number(value ?? 0)

  return Number.isFinite(quantity) ? quantity : 0
}

/**
 * The stock location the shop ships from.
 *
 * A configured id wins over a name, but only while that location still exists: a
 * stale `MAXX_STOCK_LOCATION_ID` should not stop the shop from shipping, so the
 * name match is still tried. "Yangon Warehouse" matches "yangon" as a substring;
 * an exact name match wins when several locations share the word.
 */
export function resolveActiveStockLocation(
  locations: StockLocationRef[],
  options: { configuredId?: string | null; preferredName?: string | null } = {}
): StockLocationRef | undefined {
  const configuredId = options.configuredId?.trim()
  if (configuredId) {
    const configured = locations.find((location) => location.id === configuredId)

    if (configured) {
      return configured
    }
  }

  const preferred = (options.preferredName ?? ACTIVE_STOCK_LOCATION_NAME)
    .trim()
    .toLowerCase()

  if (!preferred) {
    return undefined
  }

  const named = locations
    .map((location) => ({
      location,
      name: (location.name ?? "").trim().toLowerCase(),
    }))
    .filter((entry) => entry.name.includes(preferred))

  return (named.find((entry) => entry.name === preferred) ?? named[0])?.location
}

/**
 * What has to be written to empty every other location into the target.
 *
 * Pure: the levels are only read here, so the rules above are testable without a
 * database. Quantities are integers; Medusa stores them as `bigNumber` columns
 * and returns plain numbers in the DTO.
 */
export function planStockMove(
  levels: InventoryLevelRef[],
  targetLocationId: string
): StockMovePlan {
  const targetStocked = new Map<string, number>()
  for (const level of levels) {
    if (level.location_id === targetLocationId) {
      targetStocked.set(level.inventory_item_id, quantityOf(level.stocked_quantity))
    }
  }

  const movedUnitsByItem = new Map<string, number>()
  const clear: LevelQuantity[] = []
  const remove: StockMovePlan["remove"] = []

  for (const level of levels) {
    if (level.location_id === targetLocationId) {
      continue
    }

    const stocked = quantityOf(level.stocked_quantity)
    const reserved = quantityOf(level.reserved_quantity)
    const incoming = quantityOf(level.incoming_quantity)
    const available = stocked - reserved

    if (available > 0) {
      movedUnitsByItem.set(
        level.inventory_item_id,
        (movedUnitsByItem.get(level.inventory_item_id) ?? 0) + available
      )
    }

    if (reserved > 0) {
      // The level has to survive at exactly the reserved amount: the reservation
      // rows still point at it, and 0 available keeps the shop from selling it.
      if (available > 0) {
        clear.push({
          inventory_item_id: level.inventory_item_id,
          location_id: level.location_id,
          stocked_quantity: reserved,
        })
      }

      continue
    }

    if (incoming > 0) {
      // A delivery is booked against this level; keep it so the incoming units
      // still have somewhere to land.
      continue
    }

    remove.push({
      id: level.id,
      location_id: level.location_id,
      inventory_item_id: level.inventory_item_id,
    })
  }

  const create: LevelQuantity[] = []
  const update: LevelQuantity[] = []

  for (const [inventory_item_id, units] of movedUnitsByItem) {
    const existing = targetStocked.get(inventory_item_id)

    if (existing === undefined) {
      create.push({
        inventory_item_id,
        location_id: targetLocationId,
        stocked_quantity: units,
      })
    } else {
      update.push({
        inventory_item_id,
        location_id: targetLocationId,
        stocked_quantity: existing + units,
      })
    }
  }

  return {
    create,
    update,
    clear,
    remove,
    movedUnits: [...movedUnitsByItem.values()].reduce((total, units) => total + units, 0),
  }
}

/** Every inventory level in the shop, page by page. */
async function listAllLevels(container: MedusaContainer): Promise<InventoryLevelRef[]> {
  const inventory = container.resolve(Modules.INVENTORY)
  const levels: InventoryLevelRef[] = []

  for (let skip = 0; ; skip += PAGE_SIZE) {
    const page = (await inventory.listInventoryLevels(
      {},
      { take: PAGE_SIZE, skip }
    )) as InventoryLevelRef[]
    levels.push(...page)

    if (page.length < PAGE_SIZE) {
      return levels
    }
  }
}

function chunked<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = []

  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }

  return chunks
}

/**
 * Empties every stock location into the shop's own one.
 *
 * Idempotent: once the other locations hold nothing, the next run plans no
 * writes. `dryRun` reports the same plan without writing, and `target` overrides
 * the resolution with a location id or name, which is what the `medusa exec`
 * wrapper offers before a real move.
 */
export async function moveStockToActiveLocation(
  { container }: { container: MedusaContainer },
  options: { dryRun?: boolean; target?: string } = {}
): Promise<StockMoveOutcome | undefined> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)

  const { data: locationRows } = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
  })
  const locations = (locationRows ?? []) as StockLocationRef[]
  const preferredName =
    process.env.MAXX_ACTIVE_STOCK_LOCATION?.trim() || ACTIVE_STOCK_LOCATION_NAME

  const explicitTarget = options.target?.trim()
  const target = explicitTarget
    ? locations.find((location) => location.id === explicitTarget) ??
      resolveActiveStockLocation(locations, { preferredName: explicitTarget })
    : resolveActiveStockLocation(locations, {
        configuredId: process.env.MAXX_STOCK_LOCATION_ID,
        preferredName,
      })

  if (!target) {
    const known = locations
      .map((location) => `${location.name ?? location.id} (${location.id})`)
      .join(", ")
    logger.warn(
      `No stock location named "${explicitTarget || preferredName}" (found: ${known || "none"}); nothing was moved. Create it in Admin -> Settings -> Locations, point MAXX_STOCK_LOCATION_ID or MAXX_ACTIVE_STOCK_LOCATION at it, or pass --to=<id or name>: npx medusa exec ./src/scripts/move-stock-to-active-location.ts -- --to=<location>`
    )

    return undefined
  }

  const levels = await listAllLevels(container)
  const plan = planStockMove(levels, target.id)
  const moving = [...plan.create, ...plan.update, ...plan.clear]
  const sources = locations.filter(
    (location) =>
      location.id !== target.id &&
      plan.remove.some((entry) => entry.location_id === location.id)
  )
  const outcome: StockMoveOutcome = { target, sources, plan }

  if (!moving.length && !plan.remove.length) {
    logger.info(
      `Every inventory level already belongs to "${target.name ?? target.id}"; nothing to move.`
    )

    return outcome
  }

  const summary = `Moved ${plan.movedUnits} unit(s) of ${plan.create.length + plan.update.length} inventory item(s) to "${target.name ?? target.id}" and emptied ${sources.length} other location(s).`

  if (options.dryRun) {
    logger.info(`Dry run: ${summary} Nothing was written.`)

    return outcome
  }

  for (const batch of chunked(plan.create, WRITE_BATCH_SIZE)) {
    await createInventoryLevelsWorkflow(container).run({
      input: { inventory_levels: batch },
    })
  }

  for (const batch of chunked([...plan.update, ...plan.clear], WRITE_BATCH_SIZE)) {
    await updateInventoryLevelsWorkflow(container).run({ input: { updates: batch } })
  }

  for (const batch of chunked(plan.remove, WRITE_BATCH_SIZE)) {
    await deleteInventoryLevelsWorkflow(container).run({
      input: { id: batch.map((entry) => entry.id), force: true },
    })
  }

  logger.info(summary)

  if (plan.clear.length) {
    logger.warn(
      `${plan.clear.length} level(s) keep stock at their old location because reservations point at them; they read 0 available there and are released as those orders are handled.`
    )
  }

  return outcome
}
