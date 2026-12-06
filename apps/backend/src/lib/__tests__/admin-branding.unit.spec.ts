/// <reference types="jest" />

import { runInNewContext } from "node:vm"
import { ADMIN_BRAND_NAME, adminBrandingPlugin } from "../admin-branding"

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
