/**
 * Empties the warehouses the starter seed created into the shop's own location.
 *
 * The admin Inventory page lists one row per inventory item, so a shop whose
 * levels all point at "European Warehouse" has to open every row to find out that
 * the units are parked in a warehouse it never picks from. This run moves them to
 * the location the shop ships from - `MAXX_STOCK_LOCATION_ID`, else the location
 * named by `MAXX_ACTIVE_STOCK_LOCATION` ("Yangon") - and reports the count in the
 * deploy log. See `lib/stock-location-move.ts` for the rules; reservations and
 * incoming deliveries stay where they are.
 *
 * Runs once, on the next `medusa db:migrate` that ships this file. To move stock
 * again after adding another warehouse, run
 * `npx medusa exec ./src/scripts/move-stock-to-active-location.ts`.
 */
import { MedusaContainer } from "@medusajs/framework"
import { moveStockToActiveLocation } from "../lib/stock-location-move"

export default async function moveStockToActiveLocationMigration({
  container,
}: {
  container: MedusaContainer
}) {
  await moveStockToActiveLocation({ container })
}
