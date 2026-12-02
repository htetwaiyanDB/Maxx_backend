/// <reference types="jest" />

import { isLoopbackUrl, resolvePublicOrigin, resolveStaticFilesUrl, rewriteLoopbackUrl } from "../public-file-url"

describe("resolveStaticFilesUrl", () => {
  it("builds the static prefix from the configured public origin", () => {
    expect(resolveStaticFilesUrl({ BACKEND_URL: "https://apimedusa.winterarc.asia" })).toBe(
      "https://apimedusa.winterarc.asia/static"
    )
  })

  it("never produces the localhost fallback once an origin is configured", () => {
    // The bug this guards: an unset value produced
    // http://localhost:9000/static/... links in the admin.
    expect(resolveStaticFilesUrl({ BACKEND_URL: "https://shop.example.com" })).not.toContain("localhost")
  })

  it("does not append the static path twice", () => {
    expect(resolveStaticFilesUrl({ BACKEND_URL: "https://shop.example.com/static" })).toBe(
      "https://shop.example.com/static"
    )
    expect(resolveStaticFilesUrl({ BACKEND_URL: "https://shop.example.com/static/" })).toBe(
      "https://shop.example.com/static"
    )
  })

  it("trims whitespace and trailing slashes", () => {
    expect(resolveStaticFilesUrl({ BACKEND_URL: "  https://shop.example.com//  " })).toBe(
      "https://shop.example.com/static"
    )
  })

  it("keeps a base path in front of the static path", () => {
    expect(resolveStaticFilesUrl({ BACKEND_URL: "https://example.com/backend" })).toBe(
      "https://example.com/backend/static"
    )
  })

  it("falls back to the local server and follows PORT", () => {
    expect(resolveStaticFilesUrl({})).toBe("http://localhost:9000/static")
    expect(resolveStaticFilesUrl({ PORT: "9100" })).toBe("http://localhost:9100/static")
  })

  it("treats a blank value as unset", () => {
    expect(resolveStaticFilesUrl({ BACKEND_URL: "   ", PORT: "9000" })).toBe("http://localhost:9000/static")
  })

  it("prefers BACKEND_URL over MEDUSA_BACKEND_URL", () => {
    expect(
      resolveStaticFilesUrl({
        BACKEND_URL: "https://primary.example.com",
        MEDUSA_BACKEND_URL: "https://legacy.example.com",
      })
    ).toBe("https://primary.example.com/static")
    expect(resolveStaticFilesUrl({ MEDUSA_BACKEND_URL: "https://legacy.example.com" })).toBe(
      "https://legacy.example.com/static"
    )
  })

  it("falls back to the origin the dashboard is already served from", () => {
    // A deployed .env created before BACKEND_URL existed still has ADMIN_CORS,
    // and that value names the same host from the outside.
    expect(
      resolveStaticFilesUrl({
        NODE_ENV: "production",
        ADMIN_CORS: "https://apimedusa.winterarc.asia",
        STORE_CORS: "https://shop.example.com",
      })
    ).toBe("https://apimedusa.winterarc.asia/static")
  })

  it("skips loopback entries in the CORS lists", () => {
    expect(
      resolveStaticFilesUrl({
        NODE_ENV: "production",
        ADMIN_CORS: "http://localhost:7001,https://admin.example.com",
      })
    ).toBe("https://admin.example.com/static")
  })

  it("ignores a loopback BACKEND_URL in production but keeps it in development", () => {
    const production = { NODE_ENV: "production", BACKEND_URL: "http://localhost:9000", STORE_CORS: "https://shop.example.com" }
    expect(resolveStaticFilesUrl(production)).toBe("https://shop.example.com/static")

    const development = { NODE_ENV: "development", BACKEND_URL: "http://localhost:9000" }
    expect(resolveStaticFilesUrl(development)).toBe("http://localhost:9000/static")
  })

  it("still prefers an explicit public BACKEND_URL over the CORS origins", () => {
    expect(
      resolvePublicOrigin({
        NODE_ENV: "production",
        BACKEND_URL: "https://api.example.com",
        ADMIN_CORS: "https://admin.example.com",
      })
    ).toBe("https://api.example.com")
  })
})

describe("isLoopbackUrl", () => {
  it("recognises the loopback hosts the file provider can emit", () => {
    expect(isLoopbackUrl("http://localhost:9000/static/a.csv")).toBe(true)
    expect(isLoopbackUrl("http://127.0.0.1:9000/static/a.csv")).toBe(true)
    expect(isLoopbackUrl("http://0.0.0.0:9000/static/a.csv")).toBe(true)
    expect(isLoopbackUrl("http://[::1]:9000/static/a.csv")).toBe(true)
  })

  it("rejects public URLs, relative paths and blanks", () => {
    expect(isLoopbackUrl("https://apimedusa.winterarc.asia/static/a.csv")).toBe(false)
    expect(isLoopbackUrl("/static/a.csv")).toBe(false)
    expect(isLoopbackUrl("")).toBe(false)
    expect(isLoopbackUrl(undefined)).toBe(false)
  })
})

describe("rewriteLoopbackUrl", () => {
  const publicStatic = "https://apimedusa.winterarc.asia/static"

  it("repoints a stored loopback URL at the public origin", () => {
    // This is what an export produced before BACKEND_URL was set holds, and it
    // is why the dashboard's download button did nothing.
    expect(
      rewriteLoopbackUrl(
        "http://localhost:9000/static/private-1796-01-01-inventory-item-exports.csv",
        publicStatic
      )
    ).toBe("https://apimedusa.winterarc.asia/static/private-1796-01-01-inventory-item-exports.csv")
  })

  it("keeps the file key and its sub-folders", () => {
    expect(rewriteLoopbackUrl("http://127.0.0.1:9000/static/exports/run-1.csv", publicStatic)).toBe(
      "https://apimedusa.winterarc.asia/static/exports/run-1.csv"
    )
  })

  it("honours a base path in the static prefix", () => {
    expect(rewriteLoopbackUrl("http://localhost:9000/static/a.csv", "https://example.com/backend/static")).toBe(
      "https://example.com/backend/static/a.csv"
    )
  })

  it("leaves working URLs, blank values and non-static paths alone", () => {
    expect(rewriteLoopbackUrl("https://apimedusa.winterarc.asia/static/a.csv", publicStatic)).toBe(
      "https://apimedusa.winterarc.asia/static/a.csv"
    )
    expect(rewriteLoopbackUrl(undefined, publicStatic)).toBeUndefined()
    expect(rewriteLoopbackUrl("", publicStatic)).toBe("")
    expect(rewriteLoopbackUrl("http://localhost:9000/other/a.csv", publicStatic)).toBe(
      "http://localhost:9000/other/a.csv"
    )
  })

  it("never rewrites to another loopback origin", () => {
    expect(rewriteLoopbackUrl("http://localhost:9000/static/a.csv", "http://localhost:9000/static")).toBe(
      "http://localhost:9000/static/a.csv"
    )
  })
})
