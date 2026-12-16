import { finderData } from "../../api/store/product-finder/data"
import { GET as getCatalog } from "../../api/store/maxx/catalog/route"
import { filterCatalog, type CatalogQuery } from "../maxx-catalog-filter"
import { resolveMaxxCatalogPricingContext } from "../maxx-catalog-pricing"

const HELMET_ID = "prod_01M8R80TT01SFDVH7MHVWDYH4H"
const REGION_ID = "reg_mmk"
const CHANNEL_ID = "sc_maxx"

const query: CatalogQuery = {
  q: "", category_id: "", product_brand: "", motorcycle_brand: "", motorcycle_model: "",
  model_year: null, variant: "", min_price: null, max_price: null, in_stock: false,
  discounted: false, sort: "recommended", limit: 20, offset: 0, region_id: REGION_ID,
  sales_channel_id: CHANNEL_ID,
}

function pricedProduct(id: string, amount: number | null, original = amount, channel = CHANNEL_ID) {
  return {
    id, title: "Open Face Helmet", created_at: "2026-12-01T00:00:00Z",
    sales_channels: [{ id: channel }],
    variants: [{ id: `${id}_black`, sku: "HELMET-BLACK", manage_inventory: false,
      calculated_price: amount === null ? null : {
        calculated_amount: amount, original_amount: original, currency_code: "mmk",
      } }],
  }
}

describe("MaxX catalog MMK pricing", () => {
  it("uses the requested MMK region and currency together, as product detail does", async () => {
    const graph = jest.fn(async ({ entity, context }: any) => {
      if (entity === "region") return { data: [{ id: REGION_ID, currency_code: "mmk" }] }
      if (entity === "product") {
        const pricing = context.variants.calculated_price
        if (!pricing.currency_code) throw new Error("Method calculatePrices requires currency_code in the pricing context")
        if (pricing.region_id !== REGION_ID) return { data: [pricedProduct(HELMET_ID, null)] }
        const product = pricedProduct(HELMET_ID, null)
        return { data: [{ ...product, variants: [{ ...product.variants[0], price_set: { id: "pset_helmet" } }] }] }
      }
      throw new Error(`Unexpected entity: ${entity}`)
    })
    const maxx = {
      listMotorcycleBrands: async () => [],
      listMotorcycleModels: async () => [],
      listProductCompatibilities: async () => [],
    }
    const calculatePrices = jest.fn(async () => [{ id: "pset_helmet", calculated_amount: 119000,
      original_amount: 139000, currency_code: "mmk" }])
    const scope = { resolve: (key: string) => key === "maxx" ? maxx : key === "pricing" ? { calculatePrices } : { graph } }
    const { products } = await finderData(scope, [CHANNEL_ID], REGION_ID)
    const result = filterCatalog({ products, brands: [], models: [], fitments: [], query })
    const detailPrice = 119000

    expect(result.products[0].id).toBe(HELMET_ID)
    expect(result.products[0].min_price_mmk).toBe(detailPrice)
    expect(result.products[0].variants?.[0].calculated_price?.calculated_amount).toBe(detailPrice)
    expect(result.products[0].is_discounted).toBe(true)
    expect(result.products[0].price_status).toBe("priced")
    expect(graph.mock.calls.find(([input]) => input.entity === "product")?.[0].context
      .variants.calculated_price).toMatchObject({ currency_code: "mmk", region_id: REGION_ID })
    const productQuery = graph.mock.calls.find(([input]) => input.entity === "product")?.[0]
    expect(productQuery.fields).toContain("variants.calculated_price")
    expect(productQuery.fields).toContain("variants.price_set.id")
    expect(productQuery.fields).not.toContain("variants.calculated_price.calculated_amount")
    expect(calculatePrices).toHaveBeenCalledWith({ id: ["pset_helmet"] },
      { context: expect.objectContaining({ currency_code: "mmk", region_id: REGION_ID }) })
  })

  it("selects the storefront's MMK region by default and rejects a non-MMK region", async () => {
    const graph = jest.fn(async ({ filters }: any) => ({ data: filters.id
      ? [{ id: filters.id, currency_code: "eur" }]
      : [{ id: REGION_ID, currency_code: "mmk" }] }))
    await expect(resolveMaxxCatalogPricingContext({ graph })).resolves.toMatchObject({
      currency_code: "mmk", region_id: REGION_ID,
    })
    await expect(resolveMaxxCatalogPricingContext({ graph }, "reg_eur"))
      .rejects.toThrow("INVALID_MMK_REGION")
  })

  it("filters and sorts prices recovered from the Pricing module", async () => {
    const priced = (id: string, setId: string) => {
      const product = pricedProduct(id, null)
      return { ...product, variants: [{ ...product.variants[0], price_set: { id: setId } }] }
    }
    const graph = jest.fn(async ({ entity }: any) => entity === "region"
      ? { data: [{ id: REGION_ID, currency_code: "mmk" }] }
      : { data: [priced("expensive", "set_expensive"), priced("cheap", "set_cheap")] })
    const calculatePrices = jest.fn(async () => [
      { id: "set_expensive", calculated_amount: 120000, original_amount: 120000 },
      { id: "set_cheap", calculated_amount: 25000, original_amount: 25000 },
    ])
    const maxx = { listMotorcycleBrands: async () => [], listMotorcycleModels: async () => [],
      listProductCompatibilities: async () => [] }
    const scope = { resolve: (key: string) => key === "maxx" ? maxx : key === "pricing" ? { calculatePrices } : { graph } }
    const { products } = await finderData(scope, [CHANNEL_ID], REGION_ID)
    const base = { products, brands: [], models: [], fitments: [] }
    expect(filterCatalog({ ...base, query: { ...query, sort: "price_asc" } }).products.map((product) => product.id))
      .toEqual(["cheap", "expensive"])
    expect(filterCatalog({ ...base, query: { ...query, sort: "price_desc" } }).products.map((product) => product.id))
      .toEqual(["expensive", "cheap"])
    expect(filterCatalog({ ...base, query: { ...query, min_price: 100000 } }).products.map((product) => product.id))
      .toEqual(["expensive"])
    expect(products[0].variants?.[0]).not.toHaveProperty("price_set")
  })

  it("requires an explicit region when MMK pricing is ambiguous", async () => {
    const graph = jest.fn(async () => ({ data: [
      { id: "reg_mmk_1", currency_code: "mmk" },
      { id: "reg_mmk_2", currency_code: "mmk" },
    ] }))
    await expect(resolveMaxxCatalogPricingContext({ graph })).rejects.toThrow("MMK_REGION_REQUIRED")
  })

  it("uses one computed price for ranges, discount state, sorting, and unavailable prices", () => {
    const products = [
      pricedProduct(HELMET_ID, 119000, 139000),
      pricedProduct("prod_cheaper", 55000, 55000),
      pricedProduct("prod_unpriced", null),
    ]
    const base = { products, brands: [], models: [], fitments: [], query }
    const ascending = filterCatalog({ ...base, query: { ...query, sort: "price_asc" } })
    expect(ascending.products.map((product) => product.id))
      .toEqual(["prod_cheaper", HELMET_ID, "prod_unpriced"])
    expect(ascending.products[2]).toMatchObject({ min_price_mmk: null, price_status: "unavailable" })
    expect(ascending.products[2].variants?.[0].calculated_price).toBeNull()
    const descending = filterCatalog({ ...base, query: { ...query, sort: "price_desc" } })
    expect(descending.products.map((product) => product.id))
      .toEqual([HELMET_ID, "prod_cheaper", "prod_unpriced"])
    const ranged = filterCatalog({ ...base, query: { ...query, min_price: 100000, max_price: 120000 } })
    expect(ranged.products.map((product) => product.id)).toEqual([HELMET_ID])
    const discounted = filterCatalog({ ...base, query: { ...query, discounted: true } })
    expect(discounted.products.map((product) => product.id)).toEqual([HELMET_ID])
  })

  it("does not turn calculation failures into unpriced products or leak other channels", async () => {
    const graph = jest.fn(async ({ entity }: any) => entity === "region"
      ? { data: [{ id: REGION_ID, currency_code: "mmk" }] }
      : { data: [pricedProduct(HELMET_ID, 119000), pricedProduct("other", 20000, 20000, "sc_other")] })
    const maxx = {
      listMotorcycleBrands: async () => [], listMotorcycleModels: async () => [],
      listProductCompatibilities: async () => [],
    }
    const scope = { resolve: (key: string) => key === "maxx" ? maxx : { graph } }
    const { products } = await finderData(scope, [CHANNEL_ID], REGION_ID)
    expect(products.map((product: { id: string }) => product.id)).toEqual([HELMET_ID])
    graph.mockImplementation(async ({ entity }: any) => {
      if (entity === "region") return { data: [{ id: REGION_ID, currency_code: "mmk" }] }
      throw new Error("pricing calculation failed")
    })
    await expect(finderData(scope, [CHANNEL_ID], REGION_ID)).rejects.toThrow("pricing calculation failed")
  })

  it("returns the detail API's 119000 MMK helmet price through the catalog route", async () => {
    const detail = pricedProduct(HELMET_ID, 119000, 139000)
    const graph = jest.fn(async ({ entity, context }: any) => {
      if (entity === "region") return { data: [{ id: REGION_ID, currency_code: "mmk" }] }
      if (entity === "product") {
        expect(context.variants.calculated_price).toMatchObject({
          currency_code: "mmk", region_id: REGION_ID,
        })
        return { data: [detail, pricedProduct("prod_other_channel", 10000, 10000, "sc_other")] }
      }
      throw new Error(`Unexpected entity: ${entity}`)
    })
    const maxx = {
      listMotorcycleBrands: async () => [], listMotorcycleModels: async () => [],
      listProductCompatibilities: async () => [],
    }
    const scope = { resolve: (key: string) => key === "maxx" ? maxx : { graph } }
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    await getCatalog({
      query: { region_id: REGION_ID }, scope,
      publishable_key_context: { sales_channel_ids: [CHANNEL_ID] },
    } as never, response as never)
    const catalog = response.json.mock.calls[0][0]
    expect(catalog.count).toBe(1)
    expect(catalog.products[0].id).toBe(HELMET_ID)
    expect(catalog.products[0].min_price_mmk).toBe(detail.variants[0].calculated_price?.calculated_amount)
    expect(catalog.products[0].variants[0].calculated_price)
      .toMatchObject(detail.variants[0].calculated_price!)
    expect(response.status).not.toHaveBeenCalled()
  })

  it("requires selection when a publishable key covers multiple channels", async () => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    await getCatalog({
      query: {}, publishable_key_context: { sales_channel_ids: [CHANNEL_ID, "sc_other"] },
    } as never, response as never)
    expect(response.status).toHaveBeenCalledWith(400)
    expect(response.json).toHaveBeenCalledWith({ code: "SALES_CHANNEL_SELECTION_REQUIRED" })
  })
})
