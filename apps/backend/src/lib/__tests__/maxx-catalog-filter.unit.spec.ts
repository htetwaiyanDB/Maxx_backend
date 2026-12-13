import { filterCatalog, type CatalogProduct, type CatalogQuery } from "../maxx-catalog-filter"

const query: CatalogQuery = {
  q: "", category_id: "", product_brand: "", motorcycle_brand: "", motorcycle_model: "",
  model_year: null, variant: "", min_price: null, max_price: null, in_stock: false,
  discounted: false, sort: "recommended", limit: 20, offset: 0, region_id: "", sales_channel_id: "",
}

const products: CatalogProduct[] = [
  {
    id: "helmet", title: "Helmet", created_at: "2026-12-01T00:00:00Z",
    metadata: { product_brand: "MaxX", search_keywords: ["ဦးထုပ်"] },
    categories: [{ id: "helmets", name: "Helmets", mpath: "parts.helmets" }],
    variants: [{ id: "helmet-v", sku: "HELM-1", manage_inventory: true,
      calculated_price: { calculated_amount: 50000, original_amount: 60000 } }],
  },
  {
    id: "light", title: "Headlight", created_at: "2026-12-02T00:00:00Z",
    metadata: { product_brand: "Bright" },
    categories: [{ id: "lights", name: "Lights", mpath: "parts.lights" }],
    variants: [{ id: "light-v", sku: "LIGHT-1", manage_inventory: true,
      calculated_price: { calculated_amount: 30000, original_amount: 30000 } }],
  },
  {
    id: "universal", title: "Universal cover", created_at: "2026-12-03T00:00:00Z",
    metadata: { is_universal: true },
    categories: [{ id: "covers", name: "Covers", mpath: "parts.covers" }],
    variants: [{ id: "cover-v", manage_inventory: false,
      calculated_price: { calculated_amount: 10000, original_amount: 10000 } }],
  },
]

const base = {
  products,
  brands: [{ id: "honda", name: "Honda" }],
  models: [{ id: "wave", brand_id: "honda", name: "Wave", model_year: 2020 }],
  fitments: [
    { product_id: "helmet", brand_id: "honda", model_id: "wave", is_guaranteed: true },
    { product_id: "light", brand_id: "honda", model_id: null },
  ],
  availability: { "helmet-v": 3, "light-v": 0 },
}

describe("MaxX catalog filters", () => {
  it("combines motorcycle, category tree, product brand, price, stock and discount filters", () => {
    const result = filterCatalog({
      ...base,
      query: { ...query, motorcycle_brand: "Honda", motorcycle_model: "Wave",
        category_id: "parts", product_brand: "maxx", min_price: 40000,
        max_price: 55000, in_stock: true, discounted: true },
      categoryPath: "parts",
    })
    expect(result.count).toBe(1)
    expect(result.products[0]).toMatchObject({
      id: "helmet", min_price_mmk: 50000, in_stock: true,
      compatibility: { type: "matched", is_guaranteed: true },
    })
  })

  it("searches Burmese aliases, SKU, motorcycle models and product brand", () => {
    for (const term of ["ဦးထုပ်", "HELM-1", "Wave", "MaxX"]) {
      const result = filterCatalog({ ...base, query: { ...query, q: term } })
      expect(result.products.map((product) => product.id)).toContain("helmet")
    }
  })

  it("keeps universal products unguaranteed and rejects unknown motorcycles", () => {
    const result = filterCatalog({ ...base, query: { ...query, motorcycle_brand: "honda", motorcycle_model: "wave" } })
    expect(result.products.find((product) => product.id === "universal")?.compatibility)
      .toEqual({ type: "universal", is_guaranteed: false })
    expect(filterCatalog({ ...base, query: { ...query, motorcycle_model: "unknown" } }).count).toBe(0)
  })

  it("does not include a different brand's brand-wide fitment for a model-only search", () => {
    const result = filterCatalog({
      ...base,
      brands: [...base.brands, { id: "yamaha", name: "Yamaha" }],
      fitments: [{ product_id: "light", brand_id: "yamaha", model_id: null }],
      query: { ...query, motorcycle_model: "Wave" },
    })
    expect(result.products.map((product) => product.id)).not.toContain("light")
  })

  it("sorts by actual paid-order popularity and paginates after filtering", () => {
    const result = filterCatalog({
      ...base,
      query: { ...query, sort: "popular", limit: 1, offset: 0 },
      popularity: { helmet: 2, light: 7 },
    })
    expect(result).toMatchObject({ count: 3, products: [{ id: "light" }] })
  })
})
