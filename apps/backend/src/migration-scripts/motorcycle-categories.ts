import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createProductCategoriesWorkflow,
  deleteProductCategoriesWorkflow,
  deleteProductsWorkflow,
  updateProductCategoriesWorkflow,
} from "@medusajs/medusa/core-flows"
import { MOTORCYCLE_CATEGORIES } from "../lib/motorcycle-categories"

const DEMO_CATEGORIES = [
  { handle: "shirts", name: "Shirts", productHandle: "t-shirt", productTitle: "Medusa T-Shirt" },
  { handle: "sweatshirts", name: "Sweatshirts", productHandle: "sweatshirt", productTitle: "Medusa Sweatshirt" },
  { handle: "pants", name: "Pants", productHandle: "sweatpants", productTitle: "Medusa Sweatpants" },
  { handle: "merch", name: "Merch", productHandle: "shorts", productTitle: "Medusa Shorts" },
] as const

export default async function motorcycleCategories({
  container,
}: {
  container: MedusaContainer
}) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const { data: categories } = await query.graph({
    entity: "product_category",
    fields: ["id", "name", "handle", "parent_category_id", "products.id", "products.handle", "products.title"],
    pagination: { take: 1000 },
  })
  const existing = new Map(categories.map((category) => [category.handle, category]))
  const desired = Object.entries(MOTORCYCLE_CATEGORIES)

  const demoProducts: string[] = []
  const demoCategories: string[] = []
  for (const seed of DEMO_CATEGORIES) {
    const category = existing.get(seed.handle)
    if (!category) {
      continue
    }

    if (category.name !== seed.name || categories.some((item) => item.parent_category_id === category.id)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Cannot safely remove modified demo category: ${seed.handle}`)
    }

    for (const product of category.products ?? []) {
      if (product.handle !== seed.productHandle || product.title !== seed.productTitle) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `Cannot safely remove category ${seed.handle}: it contains a non-demo product`)
      }
      demoProducts.push(product.id)
    }
    demoCategories.push(category.id)
  }

  const missing = desired.filter(([handle]) => !existing.has(handle))
  if (missing.length) {
    await createProductCategoriesWorkflow(container).run({
      input: {
        product_categories: missing.map(([handle, name]) => ({
          name,
          handle,
          is_active: true,
        })),
      },
    })
  }

  for (const [handle, name] of desired) {
    const category = existing.get(handle)
    if (category && category.name !== name) {
      await updateProductCategoriesWorkflow(container).run({
        input: { selector: { id: category.id }, update: { name } },
      })
    }
  }

  if (demoProducts.length) {
    await deleteProductsWorkflow(container).run({ input: { ids: demoProducts } })
  }
  if (demoCategories.length) {
    await deleteProductCategoriesWorkflow(container).run({ input: demoCategories })
  }

  logger.info(`Motorcycle categories are ready: ${desired.length}; removed ${demoProducts.length} demo products and ${demoCategories.length} demo categories`)
}
