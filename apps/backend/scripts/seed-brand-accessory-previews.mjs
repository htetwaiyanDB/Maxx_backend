import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const backendUrl = process.env.MAXX_BACKEND_URL?.replace(/\/$/, "")
const email = process.env.MAXX_ADMIN_EMAIL
const password = process.env.MAXX_ADMIN_PASSWORD

if (!backendUrl || !email || !password) {
  throw new Error("Set MAXX_BACKEND_URL, MAXX_ADMIN_EMAIL, and MAXX_ADMIN_PASSWORD")
}

const imageDirectory = join(dirname(fileURLToPath(import.meta.url)), "../static/brand-accessories")
const products = [
  { brand: "Honda", title: "Handlebar Phone Mount", handle: "maxx-honda-phone-mount-preview", image: "honda-phone-mount.png", category: "phone-mounts" },
  { brand: "Suzuki", title: "Riding Gloves", handle: "maxx-suzuki-riding-gloves-preview", image: "suzuki-riding-gloves.png", category: "gloves" },
  { brand: "Yamaha", title: "Tail Bag", handle: "maxx-yamaha-tail-bag-preview", image: "yamaha-tail-bag.png", category: "luggage" },
  { brand: "Kenbo", title: "Tool Roll", handle: "maxx-kenbo-tool-roll-preview", image: "kenbo-tool-roll.png", category: "maintenance" },
]

async function request(path, token, options = {}) {
  const response = await fetch(`${backendUrl}${path}`, {
    ...options,
    headers: { authorization: `Bearer ${token}`, ...options.headers },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${path} failed (${response.status}): ${body.code || body.message || "unknown error"}`)
  return body
}

const login = await fetch(`${backendUrl}/auth/user/emailpass`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password }),
})
const auth = await login.json().catch(() => ({}))
if (!login.ok || !auth.token) throw new Error(`Admin login failed (${login.status})`)

const brandResponse = await request("/admin/maxx/motorcycle-brands", auth.token)
const activeBrands = new Set(brandResponse.brands.filter((brand) => brand.is_active).map((brand) => brand.name))
for (const product of products) {
  if (!activeBrands.has(product.brand)) throw new Error(`Active motorcycle brand missing: ${product.brand}`)
}

const existingHandles = new Set()
for (let offset = 0; ; offset += 100) {
  const page = await request(`/admin/products?limit=100&offset=${offset}&fields=id,handle`, auth.token)
  for (const product of page.products) existingHandles.add(product.handle)
  if (page.products.length < 100 || existingHandles.size >= page.count) break
}

const categoryResponse = await request("/admin/product-categories?limit=100&fields=id,handle", auth.token)
const categoryIds = new Map(categoryResponse.product_categories.map((category) => [category.handle, category.id]))

for (const product of products) {
  if (existingHandles.has(product.handle)) {
    console.log(`Already exists: ${product.handle}`)
    continue
  }

  const form = new FormData()
  form.append("files", new Blob([readFileSync(join(imageDirectory, product.image))], { type: "image/png" }), product.image)
  const uploaded = await request("/admin/uploads", auth.token, { method: "POST", body: form })
  const imageUrl = uploaded.files?.[0]?.url
  if (!imageUrl) throw new Error(`Upload returned no URL for ${product.image}`)

  const created = await request("/admin/products", auth.token, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: product.title,
      handle: product.handle,
      description: `Illustrative image for the ${product.brand} accessory collection. Specifications, availability, and motorcycle fitment have not been confirmed by the shop.`,
      status: "draft",
      thumbnail: imageUrl,
      images: [{ url: imageUrl }],
      options: [{ title: "Selection", values: ["Standard"] }],
      variants: [{
        title: "Standard",
        sku: `MAXX-PREVIEW-${product.brand.toUpperCase()}-${product.handle.split("-").slice(2, -1).join("-").toUpperCase()}`,
        options: { Selection: "Standard" },
        prices: [],
        manage_inventory: true,
        allow_backorder: false,
      }],
      ...(categoryIds.has(product.category) ? { categories: [{ id: categoryIds.get(product.category) }] } : {}),
      metadata: {
        brand: product.brand,
        demo_seed: "maxx-brand-accessory-previews-v1",
        illustrative_image: true,
        product_data_pending: true,
      },
    }),
  })
  console.log(`Created ${created.product?.id || product.handle}: ${product.brand} ${product.title} (draft)`)
}
