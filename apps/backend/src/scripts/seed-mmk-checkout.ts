/**
 * Enables checkout for the MMK (Myanmar) region.
 *
 * Medusa's default seed creates a Europe region and USD/EUR shipping prices.
 * The storefront sells in MMK, so the MMK region needs:
 *
 *   1. the `mm` country assigned (a cart address in Myanmar must resolve to it)
 *   2. a service zone covering `mm` that owns the shipping options
 *   3. a flat MMK price on every shipping option, scoped to the region
 *
 * Without this, `GET /store/shipping-options?cart_id=...` returns an empty list
 * and checkout cannot complete.
 *
 *   npx medusa exec ./src/scripts/seed-mmk-checkout.ts
 *
 * The script is idempotent: existing countries and MMK prices are kept.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, LINKS, MedusaError, Modules } from "@medusajs/framework/utils"

const MMK_REGION_CURRENCY = "mmk"
const MMK_COUNTRY_CODE = "mm"

/**
 * Flat MMK shipping prices keyed by shipping option name. Options that are not
 * listed fall back to `DEFAULT_SHIPPING_PRICE_MMK`.
 */
const SHIPPING_PRICES_MMK: Record<string, number> = {
  "Standard Shipping": 1500,
  "Express Shipping": 3000,
}
const DEFAULT_SHIPPING_PRICE_MMK = 1500

type ShippingOptionPrice = {
  id: string
  currency_code: string
  price_rules?: Array<{ attribute: string; value: string }>
}

type ShippingOptionPriceLink = {
  shipping_option_id: string
  price_set_id: string
  price_set?: {
    prices?: ShippingOptionPrice[]
  }
}

type ServiceZone = {
  id: string
  name: string
  fulfillment_set_id: string
  geo_zones?: Array<{ country_code: string }>
}

type ShippingOption = { id: string; name: string; service_zone_id: string }

export default async function seedMmkCheckout({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const remoteQuery = container.resolve(ContainerRegistrationKeys.REMOTE_QUERY)
  const regionService = container.resolve(Modules.REGION)
  const fulfillmentService = container.resolve(Modules.FULFILLMENT)
  const pricingService = container.resolve(Modules.PRICING)

  const { data: regions } = await query.graph({
    entity: "region",
    fields: ["id", "name", "currency_code", "countries.iso_2"],
  })
  const region = (regions as Array<{ id: string; name: string; currency_code: string; countries?: Array<{ iso_2: string }> }>)
    .find((item) => item.currency_code?.toLowerCase() === MMK_REGION_CURRENCY)

  if (!region) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `No ${MMK_REGION_CURRENCY.toUpperCase()} region found. Create it in Medusa admin, then re-run this script.`
    )
  }

  // ---- 1. Assign Myanmar to the MMK region -------------------------------
  const countryCodes = (region.countries ?? []).map((country) => country.iso_2.toLowerCase())
  if (countryCodes.includes(MMK_COUNTRY_CODE)) {
    logger.info(`Region "${region.name}" already includes the ${MMK_COUNTRY_CODE} country.`)
  } else {
    await regionService.updateRegions(region.id, {
      countries: [...countryCodes, MMK_COUNTRY_CODE],
    })
    logger.info(`Assigned country ${MMK_COUNTRY_CODE} to region "${region.name}".`)
  }

  // ---- 2. Make the shipping options available in Myanmar -------------------
  const { data: shippingOptions } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "name", "service_zone_id"],
  })

  if (!shippingOptions?.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No shipping options found. Run the initial Medusa seed first, then re-run this script."
    )
  }

  const zones = (await fulfillmentService.listServiceZones(
    {},
    { relations: ["geo_zones"] }
  )) as ServiceZone[]
  let myanmarZone = zones.find((zone) =>
    zone.geo_zones?.some((geoZone) => geoZone.country_code?.toLowerCase() === MMK_COUNTRY_CODE)
  )

  if (myanmarZone) {
    logger.info(`Service zone "${myanmarZone.name}" (${myanmarZone.id}) already covers ${MMK_COUNTRY_CODE}.`)
  } else {
    const sourceZone = zones[0]
    if (!sourceZone) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "No service zone found. Medusa's seed data is missing; create a fulfillment set and service zone first."
      )
    }

    myanmarZone = (await fulfillmentService.createServiceZones({
      name: "Myanmar",
      fulfillment_set_id: sourceZone.fulfillment_set_id,
      geo_zones: [{ type: "country", country_code: MMK_COUNTRY_CODE }],
    })) as ServiceZone
    logger.info(`Created service zone "${myanmarZone.name}" (${myanmarZone.id}) for ${MMK_COUNTRY_CODE}.`)
  }

  const optionsToMove = (shippingOptions as ShippingOption[]).filter(
    (option) => option.service_zone_id !== myanmarZone!.id
  )

  if (optionsToMove.length) {
    await Promise.all(
      optionsToMove.map((option) =>
        fulfillmentService.updateShippingOptions(option.id, { service_zone_id: myanmarZone!.id })
      )
    )
    logger.info(
      `Moved ${optionsToMove.length} shipping option(s) to the ${MMK_COUNTRY_CODE} service zone: ` +
        optionsToMove.map((option) => option.name).join(", ")
    )
  }

  // ---- 3. Add an MMK price to every shipping option -----------------------
  // Shipping options are linked to price sets through a link module entry, so
  // `price_set_id` and the prices are read from the link service.
  const queryShippingOptionPrices = remoteQuery as unknown as (config: {
    service: string
    variables: { filters: Record<string, unknown> }
    fields: string[]
  }) => Promise<ShippingOptionPriceLink[]>

  const priceLinks = await queryShippingOptionPrices({
    service: LINKS.ShippingOptionPriceSet,
    variables: { filters: { shipping_option_id: shippingOptions.map((option: { id: string }) => option.id) } },
    fields: [
      "shipping_option_id",
      "price_set_id",
      "price_set.prices.id",
      "price_set.prices.currency_code",
      "price_set.prices.price_rules.attribute",
      "price_set.prices.price_rules.value",
    ],
  })

  const pricesByOptionId = new Map(priceLinks.map((link) => [link.shipping_option_id, link]))
  let addedPrices = 0

  for (const option of shippingOptions as Array<{ id: string; name: string }>) {
    const priceLink = pricesByOptionId.get(option.id)
    if (!priceLink?.price_set_id) {
      logger.warn(`Shipping option "${option.name}" (${option.id}) has no price set; skipping.`)
      continue
    }

    const hasMmkPrice = (priceLink.price_set?.prices ?? []).some((price) => {
      if (price.currency_code?.toLowerCase() !== MMK_REGION_CURRENCY) return false
      const rules = price.price_rules ?? []
      // A price with no rules already applies to every MMK cart; a region rule
      // must match this region for the price to be used.
      return rules.length === 0 || rules.some((rule) => rule.attribute === "region_id" && rule.value === region.id)
    })

    if (hasMmkPrice) {
      logger.info(`Shipping option "${option.name}" already has an MMK price.`)
      continue
    }

    const amount = SHIPPING_PRICES_MMK[option.name] ?? DEFAULT_SHIPPING_PRICE_MMK
    await pricingService.addPrices({
      priceSetId: priceLink.price_set_id,
      prices: [
        {
          currency_code: MMK_REGION_CURRENCY,
          amount,
          rules: { region_id: region.id },
        },
      ],
    })
    addedPrices += 1
    logger.info(`Added MMK ${amount.toLocaleString("en-US")} price to shipping option "${option.name}".`)
  }

  // Keep the final log close to the numbers so repeated runs are easy to audit.
  logger.info(
    `MMK checkout ready: ${shippingOptions.length} shipping option(s) checked, ${addedPrices} MMK price(s) added.`
  )
}
