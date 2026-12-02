/// <reference types="jest" />

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { updateProductsWorkflow } from "@medusajs/medusa/core-flows"
import demoProductMedia from "../demo-product-media"

jest.mock("@medusajs/medusa/core-flows", () => ({
  updateProductsWorkflow: jest.fn(),
}))

const PUBLIC_ORIGIN = "https://apimedusa.winterarc.asia"
const PUBLIC_STATIC = `${PUBLIC_ORIGIN}/static`
const HELMET_HANDLE = "mx-moto-helmet-full-face-helmet-road-pro"
const HELMET_PHOTO = `${PUBLIC_STATIC}/1795682291696-photo1.jpg`

/** The `.env` keys the origin resolution reads; cleared between tests. */
const ENV_KEYS = [
  "BACKEND_URL",
  "MEDUSA_BACKEND_URL",
  "ADMIN_CORS",
  "STORE_CORS",
  "AUTH_CORS",
  "PORT",
] as const

type Container = Parameters<typeof demoProductMedia>[0]["container"]
type ProductRow = {
  id: string
  handle?: string | null
  thumbnail?: string | null
  metadata?: Record<string, unknown> | null
}

const demoProduct = (id: string, handle = HELMET_HANDLE): ProductRow => ({
  id,
  handle,
  thumbnail: null,
  metadata: { demo_seed: "maxx-motorcycle-parts-v1" },
})

function fakeContainer(rows: ProductRow[]) {
  const graph = jest.fn(
    async (request: { entity: string; pagination?: { take?: number; skip?: number } }) => {
      if (request.entity !== "product") {
        throw new Error(`unexpected entity ${request.entity}`)
      }

      const skip = request.pagination?.skip ?? 0
      const take = request.pagination?.take ?? rows.length
      return { data: rows.slice(skip, skip + take) }
    }
  )
  const info = jest.fn()

  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [ContainerRegistrationKeys.LOGGER]: { info, warn: jest.fn(), error: jest.fn() },
  }

  return {
    container: { resolve: (key: string) => services[key] } as unknown as Container,
    graph,
    info,
  }
}

describe("demoProductMedia migration script", () => {
  const saved: Record<string, string | undefined> = {}
  const workflowRun = jest.fn(async (_input?: { input: { products: unknown[] } }) => ({ result: [] }))

  beforeEach(() => {
    jest.clearAllMocks()
    ;(updateProductsWorkflow as unknown as jest.Mock).mockReturnValue({ run: workflowRun })
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
    // A production .env: the dashboard's public address is in the CORS list.
    process.env.ADMIN_CORS = `http://localhost:7001,${PUBLIC_ORIGIN}`
  })

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = saved[key]
      }
    }
  })

  it("attaches the shipped photo to a demo product without one", async () => {
    const { container, info } = fakeContainer([demoProduct("prod_1")])

    await demoProductMedia({ container })

    expect(workflowRun).toHaveBeenCalledWith({
      input: {
        products: [{ id: "prod_1", thumbnail: HELMET_PHOTO, images: [{ url: HELMET_PHOTO }] }],
      },
    })
    expect(info.mock.calls[0][0]).toContain(`Attached photos to 1 demo product(s) from ${PUBLIC_STATIC}`)
  })

  it("never replaces a photo the shop uploaded itself", async () => {
    const { container, info } = fakeContainer([
      { ...demoProduct("prod_1"), thumbnail: "https://cdn.example.com/real.jpg" },
    ])

    await demoProductMedia({ container })

    expect(workflowRun).not.toHaveBeenCalled()
    expect(info).not.toHaveBeenCalled()
  })

  it("ignores products that are not demo data", async () => {
    const { container } = fakeContainer([
      { id: "prod_real", handle: HELMET_HANDLE, thumbnail: null, metadata: { brand: "Apex" } },
      { id: "prod_nometa", handle: HELMET_HANDLE, thumbnail: null, metadata: null },
    ])

    await demoProductMedia({ container })

    expect(workflowRun).not.toHaveBeenCalled()
  })

  it("ignores demo products whose category has no shipped photo", async () => {
    const { container } = fakeContainer([
      demoProduct("prod_gloves", "mx-moto-gloves-riding-gloves-urban-grip"),
    ])

    await demoProductMedia({ container })

    expect(workflowRun).not.toHaveBeenCalled()
  })

  it("does nothing while no public origin resolves", async () => {
    process.env.ADMIN_CORS = "http://localhost:7001,http://localhost:8000"
    const { container, graph } = fakeContainer([demoProduct("prod_1")])

    await demoProductMedia({ container })

    expect(graph).not.toHaveBeenCalled()
    expect(workflowRun).not.toHaveBeenCalled()
  })

  it("follows a public BACKEND_URL and reads every page", async () => {
    process.env.BACKEND_URL = "https://api.example.com"
    const rows = Array.from({ length: 201 }, (_, index) => demoProduct(`prod_${index}`))
    const { container, graph } = fakeContainer(rows)

    await demoProductMedia({ container })

    expect(graph).toHaveBeenCalledTimes(2)
    expect(workflowRun).toHaveBeenCalledTimes(1)
    const products = workflowRun.mock.calls[0][0]?.input.products ?? []
    expect(products).toHaveLength(201)
    expect(products[0]).toMatchObject({
      thumbnail: "https://api.example.com/static/1795682291696-photo1.jpg",
    })
  })
})
