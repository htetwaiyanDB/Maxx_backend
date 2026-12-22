/// <reference types="jest" />

import { runInNewContext } from "node:vm"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { ADMIN_BRAND_NAME, adminBrandingPlugin, adminBrandingViteConfig } from "../admin-branding"

it("adds branding without returning Medusa's base Vite plugins twice", () => {
  const basePlugin = { name: "vite:react-babel" }
  const result = adminBrandingViteConfig({ plugins: [basePlugin] })

  expect(result.plugins).toHaveLength(1)
  expect(result.plugins?.[0]).toHaveProperty("name", "maxx:admin-branding")
})

describe("admin tab favicon", () => {
  it.each([
    '<html><head></head><body></body></html>',
    '<html><head><link rel="icon" type="image/png" href="/old-icon.png" /></head><body></body></html>',
  ])("inserts the rounded SVG once and retains the sidebar mark", (input) => {
    const html = adminBrandingPlugin().transformIndexHtml(input)
    const links = html.match(/<link rel="icon"[^>]*>/g) ?? []
    const uri = links[0]?.match(/href="([^"]+)"/)?.[1] ?? ""

    expect(links).toHaveLength(1)
    expect(links[0]).toContain('type="image/svg+xml"')
    expect(uri).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(Buffer.from(uri.split(",")[1] ?? "", "base64")).toEqual(
      readFileSync(join(__dirname, "../assets/favicon-rounded.svg"))
    )
    expect(html).not.toContain("/old-icon.png")

    const sidebarMark = readFileSync(join(__dirname, "../assets/favicon-32x32.png")).toString("base64")
    expect(html).toContain(`--maxx-mark: url("data:image/png;base64,${sidebarMark}")`)
  })
})

describe("admin branding title", () => {
  it("keeps the two spaces without triggering a title mutation loop", () => {
    const html = adminBrandingPlugin().transformIndexHtml(
      '<html><head></head><body><div id="medusa"></div></body></html>'
    )
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]

    expect(html).toContain(`<title>${ADMIN_BRAND_NAME}</title>`)
    expect(script).toBeDefined()
    if (!script) {
      throw new Error("admin branding script was not injected")
    }

    let rawTitle = ADMIN_BRAND_NAME
    let pendingMutations = 0
    let titleWrites = 0
    let onMutation: (() => void) | undefined

    const document = {
      documentElement: {
        setAttribute: () => undefined,
        removeAttribute: () => undefined,
      },
      head: {},
      querySelector: () => ({ textContent: rawTitle }),
      get title() {
        return rawTitle.replace(/\s+/g, " ")
      },
      set title(value: string) {
        rawTitle = value
        titleWrites++
        pendingMutations++
      },
      addEventListener: () => undefined,
    }

    const window = {
      location: { pathname: "/app" },
      history: { pushState: () => undefined, replaceState: () => undefined },
      addEventListener: () => undefined,
    }

    class MutationObserver {
      constructor(callback: () => void) {
        onMutation = callback
      }

      observe() {}
    }

    runInNewContext(script, { document, window, MutationObserver })

    expect(titleWrites).toBe(0)

    // React Helmet replaces the title after a route change. Flush queued
    // observer callbacks and cap the loop so a regression fails quickly.
    rawTitle = "Products - Medusa"
    pendingMutations++
    for (let i = 0; i < 10 && pendingMutations; i++) {
      pendingMutations--
      onMutation?.()
    }

    expect(rawTitle).toBe(ADMIN_BRAND_NAME)
    expect(titleWrites).toBe(1)
    expect(pendingMutations).toBe(0)
  })
})

it("keeps the previous admin page readable while navigation loads", () => {
  const html = adminBrandingPlugin().transformIndexHtml("<html><head></head><body></body></html>")

  expect(html).toContain("main.opacity-25")
  expect(html).toContain("opacity: 1 !important")
  expect(html).not.toContain("animateRoute")
  expect(html).toContain("prefers-reduced-motion: reduce")
})
