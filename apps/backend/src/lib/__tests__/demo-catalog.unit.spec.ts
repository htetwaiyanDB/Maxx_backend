/// <reference types="jest" />

import {
  DEMO_SEED_KEY,
  demoPhotosFor,
  isDemoSeededProduct,
  missingChannelLocationLinks,
  staticFileUrls,
} from "../demo-catalog"

const PUBLIC_STATIC = "https://apimedusa.winterarc.asia/static"

describe("demo catalog helpers", () => {
  it("recognises the marker the demo seed writes", () => {
    expect(isDemoSeededProduct({ demo_seed: DEMO_SEED_KEY })).toBe(true)
    expect(isDemoSeededProduct({ brand: "Apex", demo_seed: DEMO_SEED_KEY })).toBe(true)
  })

  it("ignores products without the marker", () => {
    expect(isDemoSeededProduct(null)).toBe(false)
    expect(isDemoSeededProduct(undefined)).toBe(false)
    expect(isDemoSeededProduct("demo")).toBe(false)
    expect(isDemoSeededProduct({ demo_seed: "something-else" })).toBe(false)
    expect(isDemoSeededProduct({ brand: "Apex" })).toBe(false)
  })

  it("resolves the shipped photos against the public static mount", () => {
    expect(demoPhotosFor("mx-moto-helmet-full-face-helmet-road-pro", PUBLIC_STATIC)).toEqual([
      `${PUBLIC_STATIC}/1795682291696-photo1.jpg`,
    ])
  })

  it("has no photos for the categories the shop still has to photograph", () => {
    expect(demoPhotosFor("mx-moto-gloves-riding-gloves-urban-grip", PUBLIC_STATIC)).toEqual([])
    expect(demoPhotosFor(null, PUBLIC_STATIC)).toEqual([])
    expect(demoPhotosFor(undefined, PUBLIC_STATIC)).toEqual([])
  })

  it("keeps exactly one slash between the mount and the file", () => {
    expect(staticFileUrls(["photo1.jpg"], "https://api.example.com/static/")).toEqual([
      "https://api.example.com/static/photo1.jpg",
    ])
    expect(staticFileUrls(["/photo1.jpg"], PUBLIC_STATIC)).toEqual([`${PUBLIC_STATIC}/photo1.jpg`])
    expect(staticFileUrls([], PUBLIC_STATIC)).toEqual([])
  })

  it("lists every sales channel and stock location pair that is not linked", () => {
    expect(
      missingChannelLocationLinks(
        ["sc_1", "sc_2"],
        ["sloc_1", "sloc_2"],
        [{ sales_channel_id: "sc_1", stock_location_id: "sloc_1" }]
      )
    ).toEqual([
      { sales_channel_id: "sc_1", stock_location_id: "sloc_2" },
      { sales_channel_id: "sc_2", stock_location_id: "sloc_1" },
      { sales_channel_id: "sc_2", stock_location_id: "sloc_2" },
    ])
  })

  it("returns nothing when every pair is already linked", () => {
    expect(
      missingChannelLocationLinks(["sc_1"], ["sloc_1"], [
        { sales_channel_id: "sc_1", stock_location_id: "sloc_1" },
      ])
    ).toEqual([])
    expect(missingChannelLocationLinks([], ["sloc_1"], [])).toEqual([])
    expect(missingChannelLocationLinks(["sc_1"], [], [])).toEqual([])
  })
})
