import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows"
import { DEMO_SEED_KEY, DEMO_STOCK_QUANTITY, demoPhotosFor } from "../lib/demo-catalog"
import { MOTORCYCLE_CATEGORIES } from "../lib/motorcycle-categories"
import { resolveStaticFilesUrl } from "../lib/public-file-url"

const FX_MMK_PER_EUR = 2304
const products = [
  ["helmet", "Full Face Helmet Road Pro", "A full face helmet with a polycarbonate shell, clear visor, and removable washable liner.", "Apex", 189000, "color", ["Matte Black", "White"]],
  ["helmet", "Open Face Helmet City Classic", "Lightweight open face helmet with a scratch resistant visor and quick release buckle.", "RiderOne", 119000, "color", ["Black", "Ivory"]],
  ["helmet", "Dual Sport Helmet Trail X", "Adventure helmet with peak, wide eye port, and ventilation for road and trail use.", "Apex", 245000, "size", ["M", "L", "XL"]],
  ["gloves", "Riding Gloves Urban Grip", "Breathable textile riding gloves with reinforced palms and touchscreen fingertips.", "MotoFlex", 42000, "size", ["M", "L", "XL"]],
  ["gloves", "Leather Gloves Touring", "Full grain leather gloves with padded knuckles and adjustable wrist closure.", "MotoFlex", 78000, "size", ["M", "L", "XL"]],
  ["gloves", "Waterproof Winter Gloves", "Insulated waterproof gloves with anti slip palms for cool and rainy rides.", "RoadShield", 65000, "size", ["M", "L", "XL"]],
  ["jackets", "Mesh Riding Jacket Ventra", "Abrasion resistant mesh jacket with removable shoulder and elbow protectors.", "RoadShield", 285000, "size", ["M", "L", "XL"]],
  ["jackets", "All Weather Touring Jacket", "Water resistant touring jacket with liner, reflective trim, and adjustable cuffs.", "RoadShield", 365000, "size", ["M", "L", "XL"]],
  ["jackets", "Classic Motorcycle Jacket", "Everyday riding jacket with reinforced seams, zip pockets, and a relaxed fit.", "MotoFlex", 198000, "color", ["Black", "Brown"]],
  ["luggage", "Tail Bag 20L Expandable", "Weather resistant tail bag with expandable storage and quick release straps.", "CarryPro", 98000, "color", ["Black", "Grey"]],
  ["luggage", "Motorcycle Side Pannier Pair", "Pair of 18 litre soft panniers with reinforced bases and rain covers.", "CarryPro", 245000, "color", ["Black"]],
  ["luggage", "Waterproof Handlebar Pouch", "Compact handlebar pouch for small ride essentials with a waterproof zip.", "CarryPro", 38000, "color", ["Black", "Olive"]],
  ["lighting", "LED Headlight Bulb H4", "12V H4 LED replacement bulb with compact driver and bright white output.", "BrightWay", 52000, "color", ["White"]],
  ["lighting", "Auxiliary LED Fog Lamp Pair", "Pair of compact auxiliary lamps with mounting brackets and wiring harness.", "BrightWay", 128000, "color", ["White", "Amber"]],
  ["lighting", "Universal LED Tail Light", "12V universal rear lamp with brake and running light functions.", "BrightWay", 36000, "color", ["Red"]],
  ["phone-mounts", "Vibration Dampening Phone Mount", "Handlebar phone mount with adjustable clamp and vibration reducing insert.", "GripTech", 48000, "color", ["Black"]],
  ["phone-mounts", "Waterproof Phone Case Mount", "Locking waterproof phone case with adjustable motorcycle handlebar mount.", "GripTech", 62000, "size", ["M", "L"]],
  ["phone-mounts", "USB Charger Phone Mount", "Handlebar mount with dual USB charging ports and weather cover.", "GripTech", 75000, "color", ["Black"]],
  ["locks", "Hardened Steel U Lock", "Compact hardened steel U lock with two keys and protective sleeve.", "SecureRide", 58000, "color", ["Black"]],
  ["locks", "Alarm Disc Lock 110dB", "Weather resistant disc brake lock with motion alarm and reminder cable.", "SecureRide", 69000, "color", ["Black"]],
  ["locks", "Heavy Duty Chain Lock 1.2m", "Hardened chain with textile cover and a keyed lock for added security.", "SecureRide", 89000, "color", ["Black"]],
  ["mirrors", "Universal Round Bar End Mirrors", "Pair of adjustable round mirrors with CNC aluminium stems.", "MotoForm", 55000, "color", ["Black"]],
  ["mirrors", "Wide View Rear Mirrors Pair", "Pair of universal rear mirrors with vibration resistant stems.", "MotoForm", 32000, "color", ["Black", "Chrome"]],
  ["mirrors", "Folding Adventure Mirrors Pair", "Foldable mirrors designed for compact storage and trail riding.", "MotoForm", 67000, "color", ["Black"]],
  ["maintenance", "Motorcycle Chain Lube 400ml", "Spray chain lubricant formulated for routine motorcycle chain maintenance.", "MotoCare", 18000, "size", ["400ml"]],
  ["maintenance", "Compact Tyre Repair Kit", "Tubeless tyre repair kit with plugs, insertion tool, and compact case.", "MotoCare", 29000, "color", ["Black"]],
  ["maintenance", "Universal Motorcycle Tool Roll", "Essential roadside tool set in a roll pouch for basic motorcycle adjustments.", "MotoCare", 64000, "color", ["Black"]],
  ["tires", "Road Touring Tyre 90/90-17", "Tubeless road tyre with stable handling for commuter and touring motorcycles.", "TrailMark", 145000, "type", ["Tubeless"]],
  ["tires", "Rear Road Tyre 120/80-17", "Durable rear road tyre with a balanced tread for daily riding.", "TrailMark", 198000, "type", ["Tubeless"]],
  ["tires", "Dual Purpose Tyre 90/90-19", "Dual purpose front tyre with block tread for mixed road and light trail use.", "TrailMark", 172000, "type", ["Tube Type"]],
  ["accessories", "Reflective Safety Vest", "High visibility reflective vest with adjustable side fasteners.", "RoadShield", 26000, "size", ["M", "L", "XL"]],
  ["accessories", "Motorcycle Handlebar Grips Pair", "Textured rubber replacement grips designed for a secure and comfortable hold.", "MotoForm", 22000, "color", ["Black", "Red"]],
] as const

export default async function seedMotorcycleParts({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  // Photos are published by the file provider under the same public origin, so
  // the seeded products point at the /static copies shipped in the repository.
  const staticFilesUrl = resolveStaticFilesUrl(process.env)
  const [{ data: salesChannels }, { data: shippingProfiles }, { data: categories }, { data: stores }, { data: regions }, { data: locations }, { data: existing }] = await Promise.all([
    query.graph({ entity: "sales_channel", fields: ["id", "name"] }),
    query.graph({ entity: "shipping_profile", fields: ["id"] }),
    query.graph({ entity: "product_category", fields: ["id", "name", "handle"] }),
    query.graph({ entity: "store", fields: ["id", "supported_currencies.currency_code"] }),
    query.graph({ entity: "region", fields: ["id", "currency_code"] }),
    query.graph({ entity: "stock_location", fields: ["id"] }),
    query.graph({ entity: "product", fields: ["handle"] }),
  ])

  const shippingProfile = shippingProfiles[0]
  if (!salesChannels.length || !shippingProfile || !locations.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Run the initial seed first: sales channel, shipping profile, and stock location are required.")
  }
  const regionCodes = [...new Set((regions as Array<{ currency_code: string }>).map((region) => region.currency_code.toLowerCase()))]
  const storeCodes = [
    ...new Set(
      (stores[0]?.supported_currencies ?? [])
        .map((currency) => currency?.currency_code?.toLowerCase())
        .filter((code): code is string => Boolean(code))
    ),
  ]
  const currencyCodes = [...new Set(["mmk", ...regionCodes, ...storeCodes])]
  const handles = new Set(existing.map((product: { handle: string }) => product.handle))

  const categoryNames = [...new Set(products.map((product) => product[0]))]
  const missingCategories = categoryNames.filter((name) => !categories.some((category: { handle: string }) => category.handle === name))
  if (missingCategories.length) {
    await createProductCategoriesWorkflow(container).run({
      input: { product_categories: missingCategories.map((handle) => ({ name: MOTORCYCLE_CATEGORIES[handle], handle, is_active: true })) },
    })
  }
  const { data: allCategories } = await query.graph({ entity: "product_category", fields: ["id", "handle"] })
  const categoryIds = new Map(allCategories.map((category: { id: string; handle: string }) => [category.handle, category.id]))
  const pending = products.filter((product) => !handles.has(`mx-moto-${product[0]}-${product[1].toLowerCase().replace(/[^a-z0-9]+/g, "-")}`))
  let createdCount = 0
  const createdIds: string[] = []

  for (const item of pending) {
    const [category, title, description, brand, priceMmk, optionName, optionValues] = item
    const handle = `mx-moto-${category}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
    const prices = currencyCodes.map((currency_code) => ({
      currency_code,
      amount: currency_code === "mmk" ? priceMmk : Math.round(priceMmk / (currency_code === "eur" ? FX_MMK_PER_EUR : 2100) * 100) / 100,
    }))
    const variants = optionValues.map((value) => ({
      title: value,
      sku: `${handle.toUpperCase()}-${value.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}`,
      options: { [optionName]: value },
      prices,
      manage_inventory: true,
      allow_backorder: false,
    }))
    const photos = demoPhotosFor(handle, staticFilesUrl)
    const { result } = await createProductsWorkflow(container).run({
      input: {
        products: [{
          title,
          handle,
          description: `${description} Brand: ${brand}. Demo catalog item; confirm fitment, specifications, and stock before sale.`,
          status: ProductStatus.PUBLISHED,
          metadata: { brand, demo_seed: DEMO_SEED_KEY, price_currency_note: "MMK prices are the source; other currencies are demo conversions." },
          category_ids: [categoryIds.get(category)!],
          sales_channels: salesChannels.map((salesChannel: { id: string }) => ({ id: salesChannel.id })),
          shipping_profile_id: shippingProfile.id,
          options: [{ title: optionName, values: [...optionValues] }],
          // Without a photo the storefront has nothing to paint in the product
          // card, so the shipped demo photos are attached at creation time.
          images: photos.map((url) => ({ url })),
          ...(photos[0] ? { thumbnail: photos[0] } : {}),
          variants,
        }],
      },
    })
    createdCount += result.length
    createdIds.push(...result.map((product) => product.id))
  }

  if (createdIds.length) {
    const { data: variants } = await query.graph({
      entity: "product_variant",
      fields: ["id", "product.id", "inventory_items.inventory_item_id"],
      filters: { product_id: createdIds },
    })
    const inventoryLevels = variants.flatMap((variant: any) => (variant.inventory_items ?? []).map((item: any) => ({
      inventory_item_id: item.inventory_item_id,
      location_id: locations[0].id,
      stocked_quantity: DEMO_STOCK_QUANTITY,
    })))
    if (inventoryLevels.length) await createInventoryLevelsWorkflow(container).run({ input: { inventory_levels: inventoryLevels } })
    const search = container.resolve(Modules.SEARCH)
    await search.ingest({ name: "product.created", data: createdIds.map((id) => ({ id })) } as never)
  }
  logger.info(`Motorcycle demo catalog complete: created ${createdCount}, skipped ${products.length - createdCount} existing products. Active sales channels: ${salesChannels.map((channel: { name: string }) => channel.name).join(", ")}.`) 
}
