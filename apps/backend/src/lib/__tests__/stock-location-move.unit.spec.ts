/// <reference types="jest" />

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  deleteInventoryLevelsWorkflow,
  updateInventoryLevelsWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  moveStockToActiveLocation,
  planStockMove,
  resolveActiveStockLocation,
  StockLocationRef,
} from "../stock-location-move"

jest.mock("@medusajs/medusa/core-flows", () => ({
  createInventoryLevelsWorkflow: jest.fn(),
  updateInventoryLevelsWorkflow: jest.fn(),
  deleteInventoryLevelsWorkflow: jest.fn(),
}))

const EUROPE = "sloc_europe"
const YANGON = "sloc_yangon"

const EUROPE_WAREHOUSE = { id: EUROPE, name: "European Warehouse" }
const YANGON_WAREHOUSE = { id: YANGON, name: "Yangon Warehouse" }

type Level = {
  id: string
  inventory_item_id: string
  location_id: string
  stocked_quantity?: number | null
  reserved_quantity?: number | null
  incoming_quantity?: number | null
}

const level = (over: Partial<Level> & { id: string }): Level => ({
  inventory_item_id: "iitem_1",
  location_id: EUROPE,
  stocked_quantity: 20,
  reserved_quantity: 0,
  incoming_quantity: 0,
  ...over,
})

type Container = Parameters<typeof moveStockToActiveLocation>[0]["container"]

function fakeContainer(input: { locations?: StockLocationRef[]; levels?: Level[] } = {}) {
  const locations = input.locations ?? [EUROPE_WAREHOUSE, YANGON_WAREHOUSE]
  const levels = input.levels ?? []

  const graph = jest.fn(async () => ({ data: locations }))
  const info = jest.fn()
  const warn = jest.fn()
  const listInventoryLevels = jest.fn(
    async (_filters: unknown, config?: { skip?: number; take?: number }) => {
      const skip = config?.skip ?? 0
      const take = config?.take ?? levels.length

      return levels.slice(skip, skip + take)
    }
  )

  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: { info, warn, error: jest.fn() },
    [Modules.INVENTORY]: { listInventoryLevels },
  }

  return {
    container: { resolve: (key: string) => services[key] } as unknown as Container,
    info,
    warn,
    listInventoryLevels,
  }
}

describe("resolveActiveStockLocation", () => {
  it("takes the configured id while that location still exists", () => {
    expect(
      resolveActiveStockLocation([EUROPE_WAREHOUSE, YANGON_WAREHOUSE], {
        configuredId: EUROPE,
        preferredName: "yangon",
      })
    ).toBe(EUROPE_WAREHOUSE)
  })

  it("matches the shop location by name, ignoring case and padding", () => {
    expect(
      resolveActiveStockLocation([
        EUROPE_WAREHOUSE,
        { id: YANGON, name: "  yangon warehouse " },
      ])
    ).toMatchObject({ id: YANGON })
  })

  it("prefers an exact name over a longer one", () => {
    const exact = { id: "sloc_exact", name: "Yangon" }
    const longer = { id: "sloc_long", name: "Yangon Warehouse" }

    expect(resolveActiveStockLocation([longer, exact])).toBe(exact)
  })

  it("falls back to the name when the configured id is gone", () => {
    expect(
      resolveActiveStockLocation([EUROPE_WAREHOUSE, YANGON_WAREHOUSE], {
        configuredId: "sloc_deleted",
      })
    ).toBe(YANGON_WAREHOUSE)
  })

  it("returns nothing when no location matches", () => {
    expect(resolveActiveStockLocation([EUROPE_WAREHOUSE])).toBeUndefined()
    expect(resolveActiveStockLocation([])).toBeUndefined()
  })
})

describe("planStockMove", () => {
  it("moves every available unit to the target and frees the old level", () => {
    const plan = planStockMove(
      [
        level({ id: "ilev_1", inventory_item_id: "iitem_a", stocked_quantity: 40 }),
        level({ id: "ilev_2", inventory_item_id: "iitem_b", stocked_quantity: 20 }),
      ],
      YANGON
    )

    expect(plan.create).toEqual([
      { inventory_item_id: "iitem_a", location_id: YANGON, stocked_quantity: 40 },
      { inventory_item_id: "iitem_b", location_id: YANGON, stocked_quantity: 20 },
    ])
    expect(plan.update).toEqual([])
    expect(plan.clear).toEqual([])
    expect(plan.remove.map((entry) => entry.id)).toEqual(["ilev_1", "ilev_2"])
    expect(plan.movedUnits).toBe(60)
  })

  it("raises an existing target level instead of creating a second one", () => {
    const plan = planStockMove(
      [
        level({ id: "ilev_source", stocked_quantity: 40 }),
        level({ id: "ilev_target", location_id: YANGON, stocked_quantity: 5 }),
      ],
      YANGON
    )

    expect(plan.create).toEqual([])
    expect(plan.update).toEqual([
      { inventory_item_id: "iitem_1", location_id: YANGON, stocked_quantity: 45 },
    ])
  })

  it("sums two warehouses of the same item into one level", () => {
    const plan = planStockMove(
      [
        level({ id: "ilev_1", location_id: EUROPE, stocked_quantity: 10 }),
        level({ id: "ilev_2", location_id: "sloc_spare", stocked_quantity: 15 }),
      ],
      YANGON
    )

    expect(plan.create).toEqual([
      { inventory_item_id: "iitem_1", location_id: YANGON, stocked_quantity: 25 },
    ])
  })

  it("leaves reserved units on the level the reservation points at", () => {
    const plan = planStockMove(
      [level({ id: "ilev_1", stocked_quantity: 20, reserved_quantity: 5 })],
      YANGON
    )

    expect(plan.create).toEqual([
      { inventory_item_id: "iitem_1", location_id: YANGON, stocked_quantity: 15 },
    ])
    expect(plan.clear).toEqual([
      { inventory_item_id: "iitem_1", location_id: EUROPE, stocked_quantity: 5 },
    ])
    expect(plan.remove).toEqual([])
  })

  it("keeps a level that still expects a delivery", () => {
    const plan = planStockMove(
      [level({ id: "ilev_1", stocked_quantity: 0, incoming_quantity: 12 })],
      YANGON
    )

    expect(plan.create).toEqual([])
    expect(plan.clear).toEqual([])
    expect(plan.remove).toEqual([])
  })

  it("ignores the levels that already belong to the target", () => {
    const plan = planStockMove(
      [level({ id: "ilev_1", location_id: YANGON, stocked_quantity: 20 })],
      YANGON
    )

    expect(plan.create).toEqual([])
    expect(plan.update).toEqual([])
    expect(plan.clear).toEqual([])
    expect(plan.remove).toEqual([])
    expect(plan.movedUnits).toBe(0)
  })

  it("deletes an empty level of another location instead of moving nothing", () => {
    const plan = planStockMove([level({ id: "ilev_1", stocked_quantity: 0 })], YANGON)

    expect(plan.create).toEqual([])
    expect(plan.remove).toEqual([
      { id: "ilev_1", location_id: EUROPE, inventory_item_id: "iitem_1" },
    ])
  })
})

describe("moveStockToActiveLocation", () => {
  const ORIGINAL_ENV = {
    configuredId: process.env.MAXX_STOCK_LOCATION_ID,
    preferredName: process.env.MAXX_ACTIVE_STOCK_LOCATION,
  }

  const createRun = jest.fn(async (_input?: unknown) => ({ result: [] }))
  const updateRun = jest.fn(async (_input?: unknown) => ({ result: [] }))
  const deleteRun = jest.fn(async (_input?: unknown) => ({ result: [] }))

  beforeEach(() => {
    jest.clearAllMocks()
    delete process.env.MAXX_STOCK_LOCATION_ID
    delete process.env.MAXX_ACTIVE_STOCK_LOCATION
    ;(createInventoryLevelsWorkflow as unknown as jest.Mock).mockReturnValue({
      run: createRun,
    })
    ;(updateInventoryLevelsWorkflow as unknown as jest.Mock).mockReturnValue({
      run: updateRun,
    })
    ;(deleteInventoryLevelsWorkflow as unknown as jest.Mock).mockReturnValue({
      run: deleteRun,
    })
  })

  afterAll(() => {
    if (ORIGINAL_ENV.configuredId === undefined) {
      delete process.env.MAXX_STOCK_LOCATION_ID
    } else {
      process.env.MAXX_STOCK_LOCATION_ID = ORIGINAL_ENV.configuredId
    }

    if (ORIGINAL_ENV.preferredName === undefined) {
      delete process.env.MAXX_ACTIVE_STOCK_LOCATION
    } else {
      process.env.MAXX_ACTIVE_STOCK_LOCATION = ORIGINAL_ENV.preferredName
    }
  })

  it("writes the move through the inventory workflows", async () => {
    const { container, info } = fakeContainer({
      levels: [
        level({ id: "ilev_1", stocked_quantity: 40 }),
        level({ id: "ilev_2", inventory_item_id: "iitem_b", stocked_quantity: 20 }),
      ],
    })

    const outcome = await moveStockToActiveLocation({ container })

    expect(outcome?.target).toBe(YANGON_WAREHOUSE)
    expect(createRun).toHaveBeenCalledWith({
      input: {
        inventory_levels: [
          { inventory_item_id: "iitem_1", location_id: YANGON, stocked_quantity: 40 },
          { inventory_item_id: "iitem_b", location_id: YANGON, stocked_quantity: 20 },
        ],
      },
    })
    expect(deleteRun).toHaveBeenCalledWith({
      input: { id: ["ilev_1", "ilev_2"], force: true },
    })
    expect(updateRun).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining("Moved 60 unit(s)"))
  })

  it("reports the plan without writing on a dry run", async () => {
    const { container, info } = fakeContainer({ levels: [level({ id: "ilev_1" })] })

    const outcome = await moveStockToActiveLocation({ container }, { dryRun: true })

    expect(outcome?.plan.create).toHaveLength(1)
    expect(createRun).not.toHaveBeenCalled()
    expect(deleteRun).not.toHaveBeenCalled()
    expect(info).toHaveBeenCalledWith(expect.stringContaining("Dry run"))
  })

  it("moves nothing when the shop has no matching location", async () => {
    const { container, warn } = fakeContainer({ locations: [EUROPE_WAREHOUSE] })

    await expect(moveStockToActiveLocation({ container })).resolves.toBeUndefined()

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('No stock location named "Yangon"'))
    expect(createRun).not.toHaveBeenCalled()
    expect(deleteRun).not.toHaveBeenCalled()
  })

  it("does nothing when every level already belongs to the target", async () => {
    const { container, info } = fakeContainer({
      levels: [level({ id: "ilev_1", location_id: YANGON })],
    })

    const outcome = await moveStockToActiveLocation({ container })

    expect(outcome?.plan.remove).toEqual([])
    expect(info).toHaveBeenCalledWith(expect.stringContaining("nothing to move"))
    expect(createRun).not.toHaveBeenCalled()
    expect(deleteRun).not.toHaveBeenCalled()
  })

  it("honours MAXX_STOCK_LOCATION_ID over the default name", async () => {
    process.env.MAXX_STOCK_LOCATION_ID = EUROPE

    const { container } = fakeContainer({ levels: [level({ id: "ilev_1", location_id: YANGON })] })

    const outcome = await moveStockToActiveLocation({ container })

    expect(outcome?.target).toBe(EUROPE_WAREHOUSE)
    expect(createRun).toHaveBeenCalledWith({
      input: {
        inventory_levels: [
          { inventory_item_id: "iitem_1", location_id: EUROPE, stocked_quantity: 20 },
        ],
      },
    })
  })

  it("reads every page of inventory levels", async () => {
    const levels = Array.from({ length: 201 }, (_, index) =>
      level({ id: `ilev_${index + 1}`, inventory_item_id: `iitem_${index + 1}` })
    )
    const { container, listInventoryLevels } = fakeContainer({ levels })

    await moveStockToActiveLocation({ container })

    expect(listInventoryLevels).toHaveBeenCalledTimes(2)
    expect(listInventoryLevels.mock.calls[1][1]).toMatchObject({ skip: 200 })
  })

  it("takes an explicit target id over every other rule", async () => {
    const { container } = fakeContainer({
      locations: [EUROPE_WAREHOUSE, YANGON_WAREHOUSE],
      levels: [level({ id: "ilev_1", location_id: YANGON })],
    })

    const outcome = await moveStockToActiveLocation({ container }, { target: EUROPE })

    expect(outcome?.target).toBe(EUROPE_WAREHOUSE)
    expect(createRun).toHaveBeenCalledWith({
      input: {
        inventory_levels: [
          { inventory_item_id: "iitem_1", location_id: EUROPE, stocked_quantity: 20 },
        ],
      },
    })
  })

  it("takes an explicit target name over every other rule", async () => {
    const { container } = fakeContainer({
      levels: [level({ id: "ilev_1", location_id: YANGON })],
    })

    const outcome = await moveStockToActiveLocation(
      { container },
      { target: "european" }
    )

    expect(outcome?.target).toBe(EUROPE_WAREHOUSE)
  })
})
