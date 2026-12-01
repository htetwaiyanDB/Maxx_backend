/// <reference types="jest" />

import { resolveStaticFilesUrl } from "../public-file-url"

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
})
