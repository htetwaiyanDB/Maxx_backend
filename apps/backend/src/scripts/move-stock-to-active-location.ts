/**
 * Moves warehouse stock onto the location the shop ships from, on demand.
 *
 * The deploy runs the same move once through
 * `src/migration-scripts/move-stock-to-active-location.ts`. This wrapper is for
 * every run after that: a warehouse created later, a renamed location, or a
 * check before touching anything.
 *
 *   npx medusa exec ./src/scripts/move-stock-to-active-location.ts -- --dry-run
 *   npx medusa exec ./src/scripts/move-stock-to-active-location.ts -- --to=Yangon
 *   npx medusa exec ./src/scripts/move-stock-to-active-location.ts
 *
 * The target is `--to` (a location id or name) when given, otherwise
 * `MAXX_STOCK_LOCATION_ID`, otherwise the location whose name contains
 * `MAXX_ACTIVE_STOCK_LOCATION` ("Yangon" by default). Re-running is a no-op once
 * the other locations are empty.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { moveStockToActiveLocation } from "../lib/stock-location-move"

/** `--to=Yangon` and `--to Yangon` both name the target location. */
function readTarget(args: string[]): string | undefined {
  const joined = args.find((arg) => arg.startsWith("--to="))
  if (joined) {
    return joined.slice("--to=".length)
  }

  const index = args.indexOf("--to")

  return index >= 0 ? args[index + 1] : undefined
}

export default async function moveStockToActiveLocationScript({
  container,
  args,
}: ExecArgs) {
  const argv = args ?? []

  await moveStockToActiveLocation(
    { container },
    { dryRun: argv.includes("--dry-run"), target: readTarget(argv) }
  )
}
