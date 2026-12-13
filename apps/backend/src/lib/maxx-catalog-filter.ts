export type CatalogQuery = {
  q: string
  category_id: string
  product_brand: string
  motorcycle_brand: string
  motorcycle_model: string
  model_year: number | null
  variant: string
  min_price: number | null
  max_price: number | null
  in_stock: boolean
  discounted: boolean
  sort: "recommended" | "newest" | "popular" | "price_asc" | "price_desc"
  limit: number
  offset: number
  region_id: string
  sales_channel_id: string
}

export type CatalogProduct = {
  id: string
  title?: string | null
  subtitle?: string | null
  description?: string | null
  handle?: string | null
  created_at?: string | Date | null
  metadata?: Record<string, unknown> | null
  categories?: Array<{ id?: string; name?: string; mpath?: string }> | null
  variants?: Array<{
    id: string
    sku?: string | null
    manage_inventory?: boolean | null
    calculated_price?: { calculated_amount?: number | null; original_amount?: number | null } | null
  }> | null
  sales_channels?: Array<{ id: string }> | null
  [key: string]: unknown
}

export type CatalogBrand = { id: string; name: string; name_my?: string | null; name_en?: string | null; slug?: string }
export type CatalogModel = {
  id: string
  brand_id: string
  name: string
  name_my?: string | null
  name_en?: string | null
  model_year?: number | null
  trim?: string | null
  variant?: string | null
}
export type CatalogFitment = {
  product_id: string
  brand_id: string
  model_id?: string | null
  year_from?: number | null
  year_to?: number | null
  variant?: string | null
  is_guaranteed?: boolean | null
}

export const normalized = (value: unknown) => typeof value === "string" ? value.trim().toLocaleLowerCase() : ""

export function productBrand(product: CatalogProduct): string {
  const value = product.metadata?.product_brand
  return typeof value === "string" ? value.trim() : ""
}

function namesMatch(value: string, names: unknown[]) {
  return names.some((name) => normalized(name) === value)
}

function priceOf(product: CatalogProduct) {
  const variants = (product.variants ?? []).filter((variant) =>
    typeof variant.calculated_price?.calculated_amount === "number"
  )
  const prices = variants.map((variant) => Number(variant.calculated_price?.calculated_amount))
  return {
    min: prices.length ? Math.min(...prices) : null,
    discounted: variants.some((variant) =>
      Number(variant.calculated_price?.original_amount ?? variant.calculated_price?.calculated_amount) >
      Number(variant.calculated_price?.calculated_amount)
    ),
  }
}

function inStock(product: CatalogProduct, availability: Record<string, number | null>) {
  return (product.variants ?? []).some((variant) =>
    variant.manage_inventory === false || (availability[variant.id] ?? 0) > 0
  )
}

export function filterCatalog(input: {
  products: CatalogProduct[]
  brands: CatalogBrand[]
  models: CatalogModel[]
  fitments: CatalogFitment[]
  query: CatalogQuery
  categoryPath?: string
  availability?: Record<string, number | null>
  popularity?: Record<string, number>
}) {
  const { products, brands, models, fitments, query, categoryPath } = input
  const availability = input.availability ?? {}
  const popularity = input.popularity ?? {}
  const brandName = normalized(query.motorcycle_brand)
  const modelName = normalized(query.motorcycle_model)
  const requestedBrandIds = new Set(brands.filter((brand) => !brandName ||
    namesMatch(brandName, [brand.id, brand.name, brand.name_my, brand.name_en, brand.slug])
  ).map((brand) => brand.id))
  const requestedModels = models.filter((model) => requestedBrandIds.has(model.brand_id) &&
    (!modelName || namesMatch(modelName, [model.id, model.name, model.name_my, model.name_en])) &&
    (query.model_year === null || model.model_year === query.model_year) &&
    (!query.variant || namesMatch(normalized(query.variant), [model.variant, model.trim]))
  )
  const requestedModelIds = new Set(requestedModels.map((model) => model.id))
  const motorcycleSelected = Boolean(brandName || modelName || query.model_year !== null || query.variant)
  const modelSelected = Boolean(modelName || query.model_year !== null || query.variant)
  const matchedBrandIds = modelSelected
    ? new Set(requestedModels.map((model) => model.brand_id))
    : requestedBrandIds
  if ((brandName && !requestedBrandIds.size) || (modelSelected && !requestedModelIds.size)) {
    return { products: [], count: 0 }
  }
  const productFitments = new Map<string, CatalogFitment[]>()
  for (const fitment of fitments) {
    const rows = productFitments.get(fitment.product_id) ?? []
    rows.push(fitment)
    productFitments.set(fitment.product_id, rows)
  }

  const results = products.flatMap((product) => {
    const brand = productBrand(product)
    const productRows = productFitments.get(product.id) ?? []
    const matchedFitments = productRows.filter((row) => matchedBrandIds.has(row.brand_id) &&
      (!modelSelected || !row.model_id || requestedModelIds.has(row.model_id)) &&
      (query.model_year === null || (row.year_from == null || row.year_from <= query.model_year) &&
        (row.year_to == null || row.year_to >= query.model_year)) &&
      (!query.variant || !row.variant || normalized(row.variant) === normalized(query.variant))
    )
    const universal = product.metadata?.is_universal === true
    if (motorcycleSelected && !matchedFitments.length && !universal) return []
    if (query.category_id && !(product.categories ?? []).some((category) =>
      category.id === query.category_id || Boolean(categoryPath && category.mpath?.startsWith(`${categoryPath}.`))
    )) return []
    if (query.product_brand && normalized(brand) !== normalized(query.product_brand)) return []

    if (query.q) {
      const keyword = normalized(query.q)
      const fitmentNames = productRows.flatMap((row) => {
        const fitmentBrand = brands.find((candidate) => candidate.id === row.brand_id)
        const fitmentModel = models.find((candidate) => candidate.id === row.model_id)
        return [fitmentBrand?.name, fitmentBrand?.name_my, fitmentBrand?.name_en,
          fitmentModel?.name, fitmentModel?.name_my, fitmentModel?.name_en]
      })
      const aliases = product.metadata?.search_keywords
      const searchable = [product.title, product.subtitle, product.description, product.handle,
        product.metadata?.name_my, product.metadata?.name_en,
        ...(Array.isArray(aliases) ? aliases : []),
        brand, ...(product.categories ?? []).map((category) => category.name),
        ...(product.variants ?? []).map((variant) => variant.sku), ...fitmentNames]
      if (!searchable.some((value) => normalized(value).includes(keyword))) return []
    }

    const price = priceOf(product)
    if (query.min_price !== null || query.max_price !== null) {
      const matchingVariant = (product.variants ?? []).some((variant) => {
        const amount = variant.calculated_price?.calculated_amount
        return typeof amount === "number" &&
          (query.min_price === null || amount >= query.min_price) &&
          (query.max_price === null || amount <= query.max_price)
      })
      if (!matchingVariant) return []
    }
    if (query.discounted && !price.discounted) return []
    const hasStock = inStock(product, availability)
    if (query.in_stock && !hasStock) return []

    const { metadata, sales_channels, ...publicProduct } = product
    return [{
      ...publicProduct,
      product_brand: brand || null,
      name_my: typeof metadata?.name_my === "string" ? metadata.name_my : null,
      name_en: typeof metadata?.name_en === "string" ? metadata.name_en : null,
      min_price_mmk: price.min,
      price_status: price.min === null ? "unavailable" : "priced",
      is_discounted: price.discounted,
      in_stock: hasStock,
      compatibility: motorcycleSelected
        ? matchedFitments.length
          ? { type: "matched", is_guaranteed: matchedFitments.some((row) =>
              Boolean(row.model_id && row.is_guaranteed && requestedModelIds.has(row.model_id))) }
          : { type: "universal", is_guaranteed: false }
        : null,
    }]
  })

  const time = (value: string | Date | null | undefined) => value ? new Date(value).getTime() || 0 : 0
  results.sort((a, b) => {
    if (query.sort === "price_asc" || query.sort === "price_desc") {
      const left = a.min_price_mmk ?? (query.sort === "price_asc" ? Infinity : -Infinity)
      const right = b.min_price_mmk ?? (query.sort === "price_asc" ? Infinity : -Infinity)
      const difference = query.sort === "price_asc" ? left - right : right - left
      if (difference) return difference
    }
    if (query.sort === "popular") {
      const difference = (popularity[b.id] ?? 0) - (popularity[a.id] ?? 0)
      if (difference) return difference
    }
    if (query.sort === "recommended" && motorcycleSelected) {
      const difference = Number(b.compatibility?.type === "matched") - Number(a.compatibility?.type === "matched")
      if (difference) return difference
    }
    return time(b.created_at) - time(a.created_at) || a.id.localeCompare(b.id)
  })
  return { products: results.slice(query.offset, query.offset + query.limit), count: results.length }
}
