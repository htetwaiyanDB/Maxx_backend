/// <reference types="jest" />

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import staticFileUrls from "../static-file-urls"

const PUBLIC_ORIGIN = "https://apimedusa.winterarc.asia"
const PUBLIC_STATIC = `${PUBLIC_ORIGIN}/static`
const STORED_EXPORT = "http://localhost:9000/static/private-inventory-export.csv"

/** The `.env` keys the resolution reads; cleared between tests. */
const ENV_KEYS = ["BACKEND_URL", "MEDUSA_BACKEND_URL", "ADMIN_CORS", "STORE_CORS", "AUTH_CORS", "PORT"] as const

type Container = Parameters<typeof staticFileUrls>[0]["container"]
type NotificationRow = { id: string; data?: Record<string, unknown> | null }
type NotificationUpdate = { id: string; data?: Record<string, unknown> | null }

function exportRow(id: string, url: string | null | undefined, extra: Record<string, unknown> = {}) {
  return {
    id,
    data: {
      customer_email: "kyaw@example.com",
      file: { filename: "inventory-item-exports.csv", mimeType: "text/csv", url },
      ...extra,
    },
  }
}

function fakeContainer(rows: NotificationRow[]) {
  const updates: NotificationUpdate[] = []
  const list = jest.fn(async (_filter: unknown, options?: { take?: number; skip?: number }) => {
    const skip = options?.skip ?? 0
    const take = options?.take ?? rows.length
    return [rows.slice(skip, skip + take), rows.length] as [NotificationRow[], number]
  })
  const update = jest.fn(async (data: NotificationUpdate[]) => {
    updates.push(...data)
    return data
  })
  const info = jest.fn()

  const services: Record<string, unknown> = {
    [Modules.NOTIFICATION]: { listAndCountNotifications: list, updateNotifications: update },
    [ContainerRegistrationKeys.LOGGER]: { info, warn: jest.fn(), error: jest.fn() },
  }

  const container = {
    resolve: (key: string) => services[key],
  } as unknown as Container

  return { container, updates, list, update, info }
}

describe("staticFileUrls migration script", () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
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

  it("repoints an export link stored with a loopback origin", async () => {
    const { container, updates, list, info } = fakeContainer([exportRow("noti_1", STORED_EXPORT)])

    await staticFileUrls({ container })

    expect(list).toHaveBeenCalledWith({ channel: "feed" }, { take: 200, skip: 0 })
    expect(updates).toEqual([
      {
        id: "noti_1",
        data: {
          customer_email: "kyaw@example.com",
          file: { filename: "inventory-item-exports.csv", mimeType: "text/csv", url: `${PUBLIC_STATIC}/private-inventory-export.csv` },
        },
      },
    ])
    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0][0]).toContain("Repointed 1 stored file link(s)")
    expect(info.mock.calls[0][0]).toContain(PUBLIC_STATIC)
  })

  it("leaves rows without a loopback file link untouched", async () => {
    const { container, updates, info } = fakeContainer([
      { id: "noti_empty", data: null },
      { id: "noti_no_file", data: { customer_email: "kyaw@example.com" } },
      exportRow("noti_public", `${PUBLIC_STATIC}/private-inventory-export.csv`),
      exportRow("noti_blank", ""),
    ])

    await staticFileUrls({ container })

    expect(updates).toEqual([])
    expect(info).not.toHaveBeenCalled()
  })

  it("repairs every page of the feed", async () => {
    const rows = Array.from({ length: 201 }, (_, index) => exportRow(`noti_${index}`, `${STORED_EXPORT}?page=${index}`))
    const { container, updates, list, info } = fakeContainer(rows)

    await staticFileUrls({ container })

    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenNthCalledWith(2, { channel: "feed" }, { take: 200, skip: 200 })
    expect(updates).toHaveLength(201)
    expect(updates[200].data?.file).toMatchObject({ url: `${PUBLIC_STATIC}/private-inventory-export.csv` })
    expect(info.mock.calls[0][0]).toContain("Repointed 201 stored file link(s)")
  })

  it("does nothing when no public origin can be resolved", async () => {
    process.env.ADMIN_CORS = "http://localhost:7001,http://localhost:8000"
    const { container, updates, list, info } = fakeContainer([exportRow("noti_1", STORED_EXPORT)])

    await staticFileUrls({ container })

    expect(list).not.toHaveBeenCalled()
    expect(updates).toEqual([])
    expect(info).not.toHaveBeenCalled()
  })

  it("ignores a loopback BACKEND_URL like the running server does", async () => {
    process.env.BACKEND_URL = "http://localhost:9000"
    const { container, updates } = fakeContainer([exportRow("noti_1", STORED_EXPORT)])

    await staticFileUrls({ container })

    expect(updates).toHaveLength(1)
    expect(updates[0].data?.file).toMatchObject({ url: `${PUBLIC_STATIC}/private-inventory-export.csv` })
  })

  it("follows the public BACKEND_URL when the .env sets one", async () => {
    process.env.BACKEND_URL = "https://api.example.com"
    const { container, updates } = fakeContainer([exportRow("noti_1", STORED_EXPORT)])

    await staticFileUrls({ container })

    expect(updates[0].data?.file).toMatchObject({ url: "https://api.example.com/static/private-inventory-export.csv" })
  })
})
