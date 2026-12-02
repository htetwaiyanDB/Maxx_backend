/// <reference types="jest" />

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"
import salesChannelStock from "../sales-channel-stock"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createInventoryLevelsWorkflow: jest.fn(),
  linkSalesChannelsToStockLocationWorkflow: jest.fn(),
}))

const PUBLIC_ORIGIN = "https://apimedusa.winterarc.asia"

type Container = Parameters<typeof salesChannelStock>[0]["container"]

type VariantRow = {
  variant_id: string
  inventory_item_id: string
  variant?: {
    manage_inventory?: boolean | null
    product?: { title?: string | null; metadata?: Record<string, unknown> | null } | null
  } | null
  inventory?: { location_levels?: { location_id?: string | null }[] | null } | null
}

const demoVariant = (id: string, levels: string[] = []): VariantRow => ({
  variant_id: `variant_${id}`,
  inventory_item_id: `iitem_${id}`,
  variant: {
    manage_inventory: true,
    product: { title: `Demo ${id}`, metadata: { demo_seed: "maxx-motorcycle-parts-v1" } },
  },
  inventory: { location_levels: levels.map((location_id) => ({ location_id })) },
})

const realVariant = (id: string, levels: string[] = []): VariantRow => ({
  variant_id: `variant_${id}`,
  inventory_item_id: `iitem_${id}`,
  variant: {
    manage_inventory: true,
    product: { title: `Real ${id}`, metadata: { brand: "Apex" } },
  },
  inventory: { location_levels: levels.map((location_id) => ({ location_id })) },
})

function fakeContainer(input: {
  channels?: { id: string; name: string }[]
  locations?: { id: string; name: string }[]
  links?: { sales_channel_id: string; stock_location_id: string }[]
  rows?: VariantRow[]
}) {
  const channels = input.channels ?? [{ id: "sc_1", name: "Default Sales Channel" }]
  const locations = input.locations ?? [{ id: "sloc_1", name: "Yangon Warehouse" }]
  const links = input.links ?? []
  const rows = input.rows ?? []

  const graph = jest.fn(async (request: { entity: string; pagination?: { take?: number; skip?: number } }) => {
    switch (request.entity) {
      case "sales_channel":
        return { data: channels }
      case "stock_location":
        return { data: locations }
      case "sales_channel_locations":
        return { data: links }
      case "product_variant_inventory_items": {
        const skip = request.pagination?.skip ?? 0
        const take = request.pagination?.take ?? rows.length
        return { data: rows.slice(skip, skip + take) }
      }
      default:
        throw new Error(`unexpected entity ${request.entity}`)
    }
  })
  const info = jest.fn()
  const warn = jest.fn()

  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: { info, warn, error: jest.fn() },
  }

  return {
    container: { resolve: (key: string) => services[key] } as unknown as Container,
    graph,
    info,
    warn,
  }
}

type InventoryLevel = {
  inventory_item_id: string
  location_id?: string
  stocked_quantity?: number
}

describe("salesChannelStock migration script", () => {
  const linkRun = jest.fn(
    async (_input?: { input: { id: string; add: string[] } }) => ({ result: [] })
  )
  const inventoryRun = jest.fn(
    async (_input?: { input: { inventory_levels: InventoryLevel[] } }) => ({ result: [] })
  )

  beforeEach(() => {
    jest.clearAllMocks()
    ;(linkSalesChannelsToStockLocationWorkflow as unknown as jest.Mock).mockReturnValue({
      run: linkRun,
    })
    ;(createInventoryLevelsWorkflow as unknown as jest.Mock).mockReturnValue({
      run: inventoryRun,
    })
  })

  it("links every stock location to the sales channel so their stock is visible", async () => {
    const { container, info } = fakeContainer({ rows: [] })

    await salesChannelStock({ container })

    expect(linkRun).toHaveBeenCalledTimes(1)
    expect(linkRun).toHaveBeenCalledWith({ input: { id: "sloc_1", add: ["sc_1"] } })
    expect(info.mock.calls[0][0]).toContain("Linked 1 stock location/sales channel pair(s)")
    expect(inventoryRun).not.toHaveBeenCalled()
  })

  it("leaves an existing link alone", async () => {
    const { container, info } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
    })

    await salesChannelStock({ container })

    expect(linkRun).not.toHaveBeenCalled()
    expect(info).not.toHaveBeenCalled()
  })

  it("adds every unlinked channel of one location in a single run", async () => {
    const { container } = fakeContainer({
      channels: [
        { id: "sc_1", name: "Default Sales Channel" },
        { id: "sc_2", name: "Storefront" },
      ],
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
    })

    await salesChannelStock({ container })

    expect(linkRun).toHaveBeenCalledTimes(1)
    expect(linkRun).toHaveBeenCalledWith({ input: { id: "sloc_1", add: ["sc_2"] } })
  })

  it("stocks demo variants that never had an inventory level", async () => {
    const { container, info } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows: [demoVariant("1"), demoVariant("2")],
    })

    await salesChannelStock({ container })

    expect(inventoryRun).toHaveBeenCalledTimes(1)
    expect(inventoryRun).toHaveBeenCalledWith({
      input: {
        inventory_levels: [
          { inventory_item_id: "iitem_1", location_id: "sloc_1", stocked_quantity: 20 },
          { inventory_item_id: "iitem_2", location_id: "sloc_1", stocked_quantity: 20 },
        ],
      },
    })
    expect(info.mock.calls[0][0]).toContain("Stocked 2 demo variant(s) with 20 unit(s)")
  })

  it("never restocks a variant that already has a level", async () => {
    const { container } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows: [demoVariant("1", ["sloc_1"]), demoVariant("2", ["sloc_9"])],
    })

    await salesChannelStock({ container })

    expect(inventoryRun).not.toHaveBeenCalled()
  })

  it("only reports real products without stock instead of stocking them", async () => {
    const { container, warn } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows: [realVariant("1"), realVariant("2")],
    })

    await salesChannelStock({ container })

    expect(inventoryRun).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("2 variant(s) have no stock level at all")
  })

  it("counts each shared inventory item once", async () => {
    const shared = demoVariant("1")

    const { container } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows: [shared, demoVariant("2")],
    })

    await salesChannelStock({ container })

    expect(inventoryRun.mock.calls[0][0]?.input.inventory_levels).toHaveLength(2)
  })

  it("skips variants that do not track inventory", async () => {
    const untracked = demoVariant("1")
    untracked.variant = { manage_inventory: false, product: { metadata: { demo_seed: "maxx-motorcycle-parts-v1" } } }
    const { container, warn } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows: [untracked],
    })

    await salesChannelStock({ container })

    expect(inventoryRun).not.toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it("reads every page of variants", async () => {
    const rows = Array.from({ length: 201 }, (_, index) => demoVariant(String(index + 1)))
    const { container, graph } = fakeContainer({
      links: [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }],
      rows,
    })

    await salesChannelStock({ container })

    const pages = graph.mock.calls.filter(
      ([request]) => (request as { entity: string }).entity === "product_variant_inventory_items"
    )
    expect(pages).toHaveLength(2)
    expect((pages[1][0] as { pagination: { skip: number } }).pagination.skip).toBe(200)
    expect(inventoryRun.mock.calls[0][0]?.input.inventory_levels).toHaveLength(201)
  })

  it("stops with a warning when the store has no channel or warehouse yet", async () => {
    const { container, warn, graph } = fakeContainer({ locations: [] })

    await salesChannelStock({ container })

    expect(graph).toHaveBeenCalledTimes(3)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toContain("No sales channel or stock location")
    expect(linkRun).not.toHaveBeenCalled()
    expect(inventoryRun).not.toHaveBeenCalled()
  })
})
