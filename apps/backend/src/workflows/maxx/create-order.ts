import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, getVariantAvailability, MedusaError, Modules, QueryContext } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"
import {
  computeReservationExpiry,
  isStockReservationEnabled,
  releaseOrderStockReservations,
  reserveCheckoutStock,
  type MaxxReservationLine,
} from "../../lib/inventory-reservations"
import { MAXX_MODULE } from "../../modules/maxx"
import { syncCustomerProfile } from "../../lib/customer-profile"
import {
  assertIdempotencyKey,
  assertVoucherEligibility,
  buildCheckoutItems,
  computeOrderTotals,
  generateMaxxDisplayId,
  isActiveMaxxOrderStatus,
  MAXX_CURRENCY_CODE,
  normalizeCheckoutNote,
  normalizeCheckoutProfile,
  requirePhoneInput,
  selectQuantityTier,
  type MaxxCartItemForSnapshot,
  type MaxxCheckoutItemSnapshot,
  type MaxxCheckoutProfile,
} from "../../modules/maxx/checkout"

/** Key shape is validated by the route; the workflow accepts raw JSON values. */
export type CreateMaxxOrderInput = {
  cart_id: unknown
  idempotency_key: unknown
  customer_id?: string | null
  customer_name: unknown
  phone_number: unknown
  region: unknown
  township: unknown
  delivery_preference: unknown
  transport_gate_id?: unknown
  voucher_code?: unknown
  note?: unknown
}

/** Everything the later steps need, resolved once from the cart. */
export type PreparedMaxxCheckout = {
  cart_id: string
  idempotency_key: string
  customer_id: string | null
  profile: MaxxCheckoutProfile
  note: string | null
  items: MaxxCheckoutItemSnapshot[]
  subtotal_mmk: number
  discount_mmk: number
  total_mmk: number
  voucher_code: string | null
  sales_channel_id: string | null
  tier_pricing_applied: boolean
  cart_metadata: Record<string, unknown>
  reservation_expires_at: string | null
  reservation_enabled: boolean
  transport_gate: { id: string; company_name: string; gate_name: string } | null
}

export type PrepareMaxxCheckoutResult = {
  replayed_order: Record<string, any> | null
  prepared: PreparedMaxxCheckout | null
}

export type CreateMaxxOrderRecordResult = {
  order: Record<string, any> | null
  created: boolean
  prepared: PreparedMaxxCheckout | null
}

export type ReserveMaxxOrderResult = CreateMaxxOrderRecordResult & {
  reservation_ids: string[]
  skipped_variant_ids: string[]
}

export type CreateMaxxOrderResult = {
  order: Record<string, any>
  replayed: boolean
  created: boolean
  reservation_ids: string[]
}

export type MaxxOrderWorkflowContainer = MedusaContainer

function isUniqueViolation(error: unknown): boolean {
  const message = String((error as { message?: unknown })?.message ?? "")
  return /duplicate key value|unique constraint/i.test(message)
}

export function assertCheckoutReplayOwner(
  order: Record<string, any>, customerId: string | null, cartId: string
): void {
  if (!customerId || order.customer_id !== customerId || order.metadata?.cart_id !== cartId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_IDEMPOTENCY_KEY_CONFLICT")
  }
}

/**
 * Usage limits are counted from the orders themselves rather than a counter
 * column, so a cancelled or expired order releases its slot. Concurrent
 * checkouts are serialised per cart by the lock, which also keeps this count
 * stable for the common duplicate-submit case.
 */
export async function assertVoucherUsageLimits(
  maxx: { listMaxxOrders: (filters: any, config?: any) => Promise<any[]> },
  voucher: any,
  customerId: string | null,
  phoneNumber: string
): Promise<void> {
  if (voucher.total_usage_limit == null && voucher.per_customer_usage_limit == null) return

  const active: any[] = []
  const pageSize = 500
  for (let skip = 0; ; skip += pageSize) {
    const orders = await maxx.listMaxxOrders(
      { voucher_code: voucher.code },
      { take: pageSize, skip, order: { id: "ASC" } }
    )
    active.push(...orders.filter((order) => isActiveMaxxOrderStatus(order.order_status)))
    if (orders.length < pageSize) break
  }

  if (voucher.total_usage_limit != null && active.length >= Number(voucher.total_usage_limit)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_USAGE_LIMIT_REACHED")
  }
  if (voucher.per_customer_usage_limit != null) {
    const used = active.filter((order) =>
      customerId ? order.customer_id === customerId : order.phone_number === phoneNumber
    ).length
    if (used >= Number(voucher.per_customer_usage_limit)) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_CUSTOMER_LIMIT_REACHED")
    }
  }
}

const CART_FIELDS = [
  "id",
  "currency_code",
  "region_id",
  "completed_at",
  "customer_id",
  "sales_channel_id",
  "metadata",
  "items.id",
  "items.title",
  "items.quantity",
  "items.unit_price",
  "items.variant_id",
  "items.product_id",
  "items.product_title",
  "items.product_handle",
  "items.variant_title",
  "items.variant_sku",
  "items.thumbnail",
  "items.requires_shipping",
]

/**
 * Resolves every input the order needs from the cart, in one place, so the
 * later steps only persist what was already checked. A repeated idempotency key
 * or a cart that already produced a live order short-circuits here and the
 * remaining steps become no-ops.
 */
const prepareCheckoutStep = createStep(
  "prepare-checkout",
  async (input: CreateMaxxOrderInput, { container }): Promise<StepResponse<PrepareMaxxCheckoutResult>> => {
    const maxx = container.resolve(MAXX_MODULE)
    const query = container.resolve(ContainerRegistrationKeys.QUERY)

    const idempotencyKey = assertIdempotencyKey(input.idempotency_key)
    const cartId = typeof input.cart_id === "string" ? input.cart_id.trim() : ""
    if (!cartId) throw new MedusaError(MedusaError.Types.INVALID_DATA, "MAXX_CART_ID_REQUIRED")
    const [existingByKey] = await maxx.listMaxxOrders({ idempotency_key: idempotencyKey }, { take: 1 })
    if (existingByKey) {
      assertCheckoutReplayOwner(existingByKey, input.customer_id ?? null, cartId)
      return new StepResponse({ replayed_order: existingByKey, prepared: null })
    }

    const { data } = await query.graph({ entity: "cart", fields: CART_FIELDS, filters: { id: cartId } })
    const cart = data?.[0] as Record<string, any> | undefined
    if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "MAXX_CART_NOT_FOUND")
    if (cart.completed_at) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_CART_ALREADY_COMPLETED")
    if (String(cart.currency_code ?? "").toLowerCase() !== MAXX_CURRENCY_CODE) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_CART_CURRENCY_NOT_SUPPORTED")
    }

    const customerId = input.customer_id ?? null
    if (cart.customer_id && customerId && cart.customer_id !== customerId) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_CART_OWNERSHIP_MISMATCH")
    }

    const cartMetadata = (cart.metadata ?? {}) as Record<string, unknown>
    const previousOrderId = cartMetadata.maxx_order_id
    if (typeof previousOrderId === "string" && previousOrderId) {
      const [previous] = await maxx.listMaxxOrders({ id: previousOrderId }, { take: 1 })
      if (previous && isActiveMaxxOrderStatus(previous.order_status)) {
        assertCheckoutReplayOwner(previous, customerId, cartId)
        return new StepResponse({ replayed_order: previous, prepared: null })
      }
    }

    const profile: MaxxCheckoutProfile = {
      ...normalizeCheckoutProfile(input as Record<string, unknown>),
      phone_number: await maxx.normalizePhone(requirePhoneInput(input.phone_number)),
    }

    const cartItems = (cart.items ?? []) as MaxxCartItemForSnapshot[]
    const applyTierPricing = process.env.MAXX_APPLY_TIER_PRICING === "true"
    const variantIds = [...new Set(cartItems.map((item) => item.variant_id).filter((id): id is string => Boolean(id)))]

    // A saved cart is only a quote. Recheck current prices and channel stock at
    // submission even when this store does not reserve pending-order inventory.
    if (variantIds.length) {
      const { data: currentVariants } = await query.graph({
        entity: "product_variant",
        fields: ["id", "manage_inventory", "allow_backorder", "calculated_price", "price_set.id"],
        filters: { id: variantIds },
        context: { calculated_price: QueryContext({
          currency_code: "mmk",
          ...(cart.region_id ? { region_id: cart.region_id } : {}),
        }) },
      })
      const priceSetIds = [...new Set((currentVariants as Array<{ price_set?: { id: string } }>)
        .map((variant) => variant.price_set?.id)
        .filter((id): id is string => typeof id === "string"))]
      const pricesBySet = new Map<string, { calculated_amount?: number | string | null }>()
      const pricing = container.resolve(Modules.PRICING)
      for (let start = 0; start < priceSetIds.length; start += 100) {
        const prices = await pricing.calculatePrices(
          { id: priceSetIds.slice(start, start + 100) },
          { context: { currency_code: "mmk", ...(cart.region_id ? { region_id: cart.region_id } : {}) } }
        )
        for (const price of prices) pricesBySet.set(price.id, {
          calculated_amount: price.calculated_amount == null ? null : Number(price.calculated_amount),
        })
      }
      const byId = new Map((currentVariants as Array<{
        id: string
        manage_inventory?: boolean
        allow_backorder?: boolean
        price_set?: { id: string }
        calculated_price?: { calculated_amount?: number | null }
      }>).map((variant) => [variant.id, {
        ...variant,
        calculated_price: variant.price_set?.id
          ? pricesBySet.get(variant.price_set.id) ?? null
          : variant.calculated_price,
      }]))
      const quantities = new Map<string, number>()
      for (const item of cartItems) {
        if (!item.variant_id) continue
        const variant = byId.get(item.variant_id)
        if (!variant || variant.calculated_price?.calculated_amount == null ||
          Number(variant.calculated_price.calculated_amount) !== Number(item.unit_price)) {
          throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_CART_PRICE_CHANGED")
        }
        quantities.set(item.variant_id, (quantities.get(item.variant_id) ?? 0) + Number(item.quantity))
      }
      const trackedIds = variantIds.filter((id) => {
        const variant = byId.get(id)
        return variant?.manage_inventory !== false && variant?.allow_backorder !== true
      })
      for (let start = 0; start < trackedIds.length; start += 100) {
        const availability = await getVariantAvailability(query, {
          variant_ids: trackedIds.slice(start, start + 100),
          sales_channel_id: cart.sales_channel_id,
        })
        for (const id of trackedIds.slice(start, start + 100)) {
          if ((availability[id]?.availability ?? 0) < (quantities.get(id) ?? 0)) {
            throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "MAXX_OUT_OF_STOCK")
          }
        }
      }
    }
    const tiersByVariant = new Map<
      string,
      Array<{ min_qty: number; max_qty: number | null; tier_price_mmk: number | string }>
    >()

    if (applyTierPricing && variantIds.length) {
      const tiers = await maxx.listQuantityPriceTiers({ variant_id: variantIds, is_active: true })
      for (const tier of tiers) {
        if (!tier.variant_id) continue
        const entries = tiersByVariant.get(tier.variant_id) ?? []
        entries.push({
          min_qty: Number(tier.min_qty),
          max_qty: tier.max_qty == null ? null : Number(tier.max_qty),
          tier_price_mmk: Number(tier.tier_price_mmk),
        })
        tiersByVariant.set(tier.variant_id, entries)
      }
    }

    const { items, subtotal_mmk } = buildCheckoutItems({
      items: cartItems,
      applyTierPricing,
      tierFor: (variantId, quantity) => {
        const tiers = tiersByVariant.get(variantId)
        if (!tiers?.length) return null
        const match = selectQuantityTier(tiers, quantity)
        if (!match) return null
        return {
          tier_price_mmk: Number(match.tier_price_mmk),
          min_qty: Number(match.min_qty),
          max_qty: match.max_qty == null ? null : Number(match.max_qty),
        }
      },
    })

    let voucherCode: string | null = null
    let discount_mmk = 0
    const requestedVoucher = typeof input.voucher_code === "string" ? input.voucher_code.trim() : ""
    if (requestedVoucher) {
      const candidates = [...new Set([requestedVoucher, requestedVoucher.toUpperCase()])]
      const [voucher] = await maxx.listVouchers({ code: candidates, is_active: true }, { take: 1 })
      if (!voucher) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "VOUCHER_NOT_FOUND")

      await assertVoucherUsageLimits(maxx, voucher, customerId, profile.phone_number)

      const eligibleCategories = Array.isArray(voucher.eligible_category_ids) ? voucher.eligible_category_ids : []
      const categoryIdsByProduct = new Map<string, string[]>()
      if (eligibleCategories.length) {
        const productIds = [...new Set(items.map((item) => item.product_id).filter((id): id is string => Boolean(id)))]
        if (productIds.length) {
          const { data: products } = await query.graph({
            entity: "product",
            fields: ["id", "categories.id"],
            filters: { id: productIds },
          })
          for (const product of products as Array<{ id: string; categories?: Array<{ id: string }> }>) {
            categoryIdsByProduct.set(product.id, (product.categories ?? []).map((category) => category.id))
          }
        }
      }
      assertVoucherEligibility(
        voucher,
        items.map((item) => ({
          product_id: item.product_id,
          category_ids: item.product_id ? categoryIdsByProduct.get(item.product_id) ?? [] : [],
        }))
      )

      discount_mmk = await maxx.voucherDiscount({ voucher, subtotalMmk: subtotal_mmk })
      voucherCode = voucher.code
    }

    const { total_mmk } = computeOrderTotals({ subtotal_mmk, discount_mmk })
    let transportGate: PreparedMaxxCheckout["transport_gate"] = null
    if (input.transport_gate_id !== undefined && input.transport_gate_id !== null) {
      if (profile.delivery_preference !== "bus_gate" || typeof input.transport_gate_id !== "string" ||
          !/^[A-Za-z0-9_-]{5,100}$/.test(input.transport_gate_id)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "INVALID_TRANSPORT_GATE")
      }
      const [gate] = await maxx.listTransportGates({ id: input.transport_gate_id, is_active: true, region: profile.region }, { take: 1 })
      if (!gate) throw new MedusaError(MedusaError.Types.INVALID_DATA, "TRANSPORT_GATE_NOT_AVAILABLE")
      transportGate = { id: gate.id, company_name: gate.company_name, gate_name: gate.gate_name }
    }
    const reservationEnabled = isStockReservationEnabled()

    return new StepResponse({
      replayed_order: null,
      prepared: {
        cart_id: cartId,
        idempotency_key: idempotencyKey,
        customer_id: customerId,
        profile,
        note: normalizeCheckoutNote(input.note),
        items,
        subtotal_mmk,
        discount_mmk,
        total_mmk,
        voucher_code: voucherCode,
        sales_channel_id: cart.sales_channel_id ?? null,
        tier_pricing_applied: items.some((item) => item.tier_applied),
        cart_metadata: cartMetadata,
        reservation_expires_at: reservationEnabled ? computeReservationExpiry().toISOString() : null,
        reservation_enabled: reservationEnabled,
        transport_gate: transportGate,
      },
    })
  }
)
/**
 * Persists the order row. The unique index on `idempotency_key` is the real
 * duplicate guard: when two requests with the same key race past the replay
 * check, the loser reads back the winner's order instead of failing. A unique
 * clash on `display_id` is retried with a freshly drawn number.
 */
const createOrderRecordStep = createStep(
  "create-order-record",
  async (
    input: PrepareMaxxCheckoutResult,
    { container }
  ): Promise<StepResponse<CreateMaxxOrderRecordResult, { order_id: string } | null>> => {
    if (!input.prepared) {
      return new StepResponse({ order: input.replayed_order, created: false, prepared: null }, null)
    }
    const prepared = input.prepared
    const maxx = container.resolve(MAXX_MODULE)

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const order = await maxx.createMaxxOrders({
          display_id: generateMaxxDisplayId(),
          idempotency_key: prepared.idempotency_key,
          customer_id: prepared.customer_id,
          customer_name: prepared.profile.customer_name,
          phone_number: prepared.profile.phone_number,
          region: prepared.profile.region,
          township: prepared.profile.township,
          delivery_preference: prepared.profile.delivery_preference,
          delivery_details: prepared.transport_gate ? { transport_gate: prepared.transport_gate } : null,
          order_status: "pending",
          payment_status: "unpaid",
          delivery_status: "unfulfilled",
          // The column is jsonb, so the array is stored verbatim even though the
          // generated DTO types JSON fields as objects.
          items_snapshot: prepared.items as unknown as Record<string, unknown>,
          subtotal_mmk: prepared.subtotal_mmk,
          discount_mmk: prepared.discount_mmk,
          total_mmk: prepared.total_mmk,
          voucher_code: prepared.voucher_code,
          reservation_expires_at: prepared.reservation_expires_at
            ? new Date(prepared.reservation_expires_at)
            : null,
          metadata: {
            cart_id: prepared.cart_id,
            sales_channel_id: prepared.sales_channel_id,
            note: prepared.note,
            tier_pricing_applied: prepared.tier_pricing_applied,
            source: "maxx-checkout",
          },
        })

        return new StepResponse(
          { order: order as unknown as Record<string, any>, created: true, prepared },
          { order_id: order.id }
        )
      } catch (error) {
        const [existing] = await maxx.listMaxxOrders({ idempotency_key: prepared.idempotency_key }, { take: 1 })
        if (existing) {
          assertCheckoutReplayOwner(existing, prepared.customer_id, prepared.cart_id)
          return new StepResponse({ order: existing, created: false, prepared: null }, null)
        }
        if (!isUniqueViolation(error) || attempt === 4) throw error
      }
    }

    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "MAXX_ORDER_CREATE_FAILED")
  },
  async (compensation, { container }) => {
    if (!compensation?.order_id) return
    await container.resolve(MAXX_MODULE).deleteMaxxOrders([compensation.order_id])
  }
)

/**
 * Holds stock for the new order. Only runs when `STOCK_RESERVATION_ENABLED` is
 * on, because Medusa's own cart confirmation is not part of a MaxX checkout and
 * reserving without that flag would silently double-hold stock.
 */
const reserveOrderStockStep = createStep(
  "reserve-order-stock",
  async (
    input: CreateMaxxOrderRecordResult,
    { container }
  ): Promise<StepResponse<ReserveMaxxOrderResult, { order_id: string } | null>> => {
    if (!input.created || !input.order || !input.prepared?.reservation_enabled) {
      return new StepResponse({ ...input, reservation_ids: [], skipped_variant_ids: [] }, null)
    }

    const prepared = input.prepared
    const { reservation_ids, skipped_variant_ids } = await reserveCheckoutStock(container, {
      order_id: input.order.id,
      sales_channel_id: prepared.sales_channel_id,
      lines: prepared.items.map((item) => ({
        variant_id: item.variant_id,
        quantity: item.quantity,
        cart_item_id: item.cart_item_id,
      })),
    })

    return new StepResponse({ ...input, reservation_ids, skipped_variant_ids }, { order_id: input.order.id })
  },
  async (compensation, { container }) => {
    if (!compensation?.order_id) return
    await releaseOrderStockReservations(container, compensation.order_id)
  }
)

/**
 * Closes the checkout: stamps the cart so a repeat submit resolves to this order,
 * records the staff-facing audit trail and emits `maxx.order.created` for the
 * notification webhook.
 */
const finalizeCheckoutStep = createStep(
  "finalize-checkout",
  async (
    input: ReserveMaxxOrderResult,
    { container }
  ): Promise<
    StepResponse<
      { order: Record<string, any>; replayed: boolean },
      { cart_id: string; cart_metadata: Record<string, unknown> } | null
    >
  > => {
    // The order is the workflow's product; without it there is nothing to return,
    // so this is validated in the step (throwing in a `transform` never surfaces).
    if (!input.order) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "MAXX_ORDER_MISSING_AFTER_CHECKOUT")
    }
    if (!input.created || !input.prepared) {
      return new StepResponse({ order: input.order, replayed: true }, null)
    }

    const prepared = input.prepared
    const order = input.order
    const cartService = container.resolve(Modules.CART)
    const maxx = container.resolve(MAXX_MODULE)
    const eventBus = container.resolve(Modules.EVENT_BUS)

    await cartService.updateCarts(prepared.cart_id, {
      metadata: {
        ...prepared.cart_metadata,
        maxx_order_id: order.id,
        maxx_order_display_id: order.display_id,
        maxx_checked_out_at: new Date().toISOString(),
      },
    })

    await maxx.createMaxxAuditEvents({
      entity_type: "maxx_order",
      entity_id: order.id,
      action: "order.created",
      actor_id: prepared.customer_id,
      metadata: {
        cart_id: prepared.cart_id,
        display_id: order.display_id,
        item_count: prepared.items.length,
        subtotal_mmk: prepared.subtotal_mmk,
        discount_mmk: prepared.discount_mmk,
        total_mmk: prepared.total_mmk,
        voucher_code: prepared.voucher_code,
        reservation_ids: input.reservation_ids,
        skipped_variant_ids: input.skipped_variant_ids,
        occurred_at: new Date().toISOString(),
      },
    })

    await eventBus.emit({
      name: "maxx.order.created",
      data: {
        order_id: order.id,
        display_id: order.display_id,
        phone_number: order.phone_number,
        total_mmk: prepared.total_mmk,
      },
    })

    if (prepared.customer_id) {
      try {
        await syncCustomerProfile(container, prepared.customer_id, {
          name: prepared.profile.customer_name,
          phone: prepared.profile.phone_number,
        })
      } catch (error) {
        container.resolve(ContainerRegistrationKeys.LOGGER).warn(
          `Could not sync customer profile ${prepared.customer_id}: ${error instanceof Error ? error.message : "unknown error"}`
        )
      }
    }

    return new StepResponse(
      { order, replayed: false },
      { cart_id: prepared.cart_id, cart_metadata: prepared.cart_metadata }
    )
  },
  async (compensation, { container }) => {
    if (!compensation) return
    await container.resolve(Modules.CART).updateCarts(compensation.cart_id, {
      metadata: compensation.cart_metadata,
    })
  }
)

/**
 * The lock is held for the whole flow: two submits of the same checkout (same
 * cart or same idempotency key) are queued, so the second one finds the order
 * created by the first and replays it instead of creating another.
 */
export const createMaxxOrderWorkflow = createWorkflow(
  "create-maxx-order",
  (input: CreateMaxxOrderInput) => {
    const lockKeys = transform({ input }, ({ input }) => {
      const keys: string[] = []
      const cartId = typeof input.cart_id === "string" ? input.cart_id.trim() : ""
      if (cartId) keys.push(`maxx-checkout:cart:${cartId}`)
      const idempotencyKey = typeof input.idempotency_key === "string" ? input.idempotency_key.trim() : ""
      if (idempotencyKey) keys.push(`maxx-checkout:idempotency:${idempotencyKey}`)
      return keys
    })

    acquireLockStep({ key: lockKeys, timeout: 5, ttl: 120 })

    const prepared = prepareCheckoutStep(input)
    const record = createOrderRecordStep(prepared)
    const reserved = reserveOrderStockStep(record)
    const finalized = finalizeCheckoutStep(reserved)

    releaseLockStep({ key: lockKeys })

    return new WorkflowResponse(
      transform({ finalized, reserved }, ({ finalized, reserved }): CreateMaxxOrderResult => ({
        order: finalized.order,
        replayed: finalized.replayed,
        created: reserved.created,
        reservation_ids: reserved.reservation_ids,
      }))
    )
  }
)

export async function runCreateMaxxOrder(container: MedusaContainer, input: CreateMaxxOrderInput) {
  return createMaxxOrderWorkflow(container).run({ input })
}

