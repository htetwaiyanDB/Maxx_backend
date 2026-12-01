import { MedusaError } from "@medusajs/framework/utils"
import { DEFAULT_RESERVATION_TTL_MINUTES } from "./inventory-reservations"
import { MAXX_ORDER_STATUSES } from "./maxx-status"

/**
 * One place that reads and validates the MaxX environment.
 *
 * The checkout path reads these values on every order, so a wrong value has to
 * fail at boot instead of at the first customer. `assertMaxxRuntimeConfig` is
 * called from `medusa-config.ts`, which runs before the server accepts traffic.
 */

export type MaxxEnv = Record<string, string | undefined>

export type MaxxRuntimeConfig = {
  stockReservationEnabled: boolean
  reservationTtlMinutes: number
  stockLocationId: string | null
  applyTierPricing: boolean
  cancellableOrderStatuses: string[]
  orderConfirmationExpiryHours: number
  orderPaymentExpiryHours: number
}

const DEFAULT_CONFIRMATION_EXPIRY_HOURS = 24
const DEFAULT_PAYMENT_EXPIRY_HOURS = 48

function readPositiveInteger(raw: string | undefined, fallback: number): number {
  const value = Number(raw)
  if (!raw || !Number.isFinite(value) || value <= 0) return fallback
  return Math.floor(value)
}

function readList(raw: string | undefined, fallback: string[]): string[] {
  const values = (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  return values.length ? values : fallback
}

export function readMaxxRuntimeConfig(env: MaxxEnv = process.env): MaxxRuntimeConfig {
  const reservationEnabled = env.STOCK_RESERVATION_ENABLED === "true"
  const configuredTtl = readPositiveInteger(env.STOCK_RESERVATION_TTL_MINUTES, DEFAULT_RESERVATION_TTL_MINUTES)

  return {
    stockReservationEnabled: reservationEnabled,
    reservationTtlMinutes: configuredTtl,
    stockLocationId: env.MAXX_STOCK_LOCATION_ID?.trim() || null,
    applyTierPricing: env.MAXX_APPLY_TIER_PRICING === "true",
    cancellableOrderStatuses: readList(env.MAXX_CANCELLABLE_ORDER_STATUSES, [
      "pending",
      "awaiting_customer_confirmation",
    ]),
    orderConfirmationExpiryHours: readPositiveInteger(
      env.ORDER_CONFIRMATION_EXPIRY_HOURS,
      DEFAULT_CONFIRMATION_EXPIRY_HOURS
    ),
    orderPaymentExpiryHours: readPositiveInteger(env.ORDER_PAYMENT_EXPIRY_HOURS, DEFAULT_PAYMENT_EXPIRY_HOURS),
  }
}

/**
 * Problems that make the configuration unsafe to run with. Codes are stable and
 * are what the boot error prints, so ops can grep them in the runbook.
 */
export function validateMaxxRuntimeConfig(config: MaxxRuntimeConfig): string[] {
  const problems: string[] = []

  // Holding stock without naming the location silently falls back to "the first
  // location in the database", which is how stock gets held in the wrong place.
  if (config.stockReservationEnabled && !config.stockLocationId) {
    problems.push("MAXX_STOCK_LOCATION_NOT_CONFIGURED: set MAXX_STOCK_LOCATION_ID when STOCK_RESERVATION_ENABLED=true")
  }

  const knownStatuses = new Set<string>(MAXX_ORDER_STATUSES)
  const unknownStatuses = config.cancellableOrderStatuses.filter((status) => !knownStatuses.has(status))
  if (unknownStatuses.length) {
    problems.push(
      `MAXX_CANCELLABLE_ORDER_STATUSES_INVALID: unknown status(es) ${unknownStatuses.join(", ")}`
    )
  }

  return problems
}

export function assertMaxxRuntimeConfig(env: MaxxEnv = process.env): MaxxRuntimeConfig {
  const config = readMaxxRuntimeConfig(env)
  const problems = validateMaxxRuntimeConfig(config)
  if (problems.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `MaxX configuration is invalid\n- ${problems.join("\n- ")}`)
  }
  return config
}
