import { loadEnv, defineConfig } from '@medusajs/framework/utils'
import { adminBrandingViteConfig } from './src/lib/admin-branding'
import { assertMaxxRuntimeConfig } from './src/lib/maxx-config'
import { isLoopbackUrl, resolveStaticFilesUrl } from './src/lib/public-file-url'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

// Fails the boot (and every CLI command that loads this config) when the MaxX
// environment is unsafe, for example stock reservations enabled without a stock
// location. Codes are documented in .env.template.
assertMaxxRuntimeConfig()

const staticFilesUrl = resolveStaticFilesUrl(process.env)
// The local template includes REDIS_URL even when no Redis service is running.
// Opt in during development; production always uses the configured Redis URL.
const redisUrl = (process.env.NODE_ENV === "production" || process.env.REDIS_ENABLED === "true")
  ? process.env.REDIS_URL?.trim()
  : undefined
const workerMode = ["shared", "server", "worker"].includes(process.env.WORKER_MODE ?? "")
  ? process.env.WORKER_MODE as "shared" | "server" | "worker"
  : "shared"
const poolMax = Number(process.env.DB_POOL_MAX)

// A loopback prefix means every exported CSV and every uploaded image is linked
// by an address that only exists on this machine, which the admin then opens in
// the visitor's browser. deploy/deploy.sh refuses to release such a build, so
// this only fires when a running process has the wrong environment - say so
// instead of serving links that silently fail.
if (process.env.NODE_ENV === 'production' && isLoopbackUrl(staticFilesUrl)) {
  console.warn(
    `[medusa-config] file URLs resolve to ${staticFilesUrl}. Set BACKEND_URL to this backend's public origin ` +
      `(e.g. https://apimedusa.winterarc.asia) or downloads and images will not open.`
  )
}

const emailNotificationModule = process.env.SENDGRID_API_KEY && process.env.SENDGRID_FROM
  ? [{
      resolve: "@medusajs/medusa/notification",
      options: {
        providers: [{
          resolve: "@medusajs/medusa/notification-sendgrid",
          id: "sendgrid",
          options: {
            channels: ["email"],
            api_key: process.env.SENDGRID_API_KEY,
            from: process.env.SENDGRID_FROM,
          },
        }],
      },
    }]
  : []

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: { pool: { min: 0, max: Number.isInteger(poolMax) && poolMax > 0 ? poolMax : 5 } },
    ...(redisUrl ? { redisUrl } : {}),
    workerMode,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
      authMethodsPerActor: {
        customer: ["emailpass"],
      },
    },
  },
  featureFlags: {
    caching: Boolean(redisUrl),
    // Configurable admin tables (column visibility/order, saved views). The
    // Order list columns defined below are only rendered when this is enabled.
    view_configurations: true,
  },
  admin: {
    disable: workerMode === "worker" || process.env.ADMIN_DISABLED === "true",
    vite: adminBrandingViteConfig,
  },
  modules: [
    ...(redisUrl ? [
      { resolve: "@medusajs/medusa/event-bus-redis", options: { redisUrl, jobOptions: { removeOnComplete: { age: 3600 } } } },
      { resolve: "@medusajs/medusa/workflow-engine-redis", options: { redis: { redisUrl } } },
      { resolve: "@medusajs/medusa/caching", options: { providers: [{ resolve: "@medusajs/medusa/caching-redis", id: "caching-redis", is_default: true, options: { redisUrl, prefix: "maxx:cache:", ttl: 300 } }] } },
      { resolve: "@medusajs/medusa/locking", options: { providers: [{ resolve: "@medusajs/medusa/locking-redis", id: "locking-redis", is_default: true, options: { redisUrl, namespace: "maxx:lock:" } }] } },
    ] : []),
    ...emailNotificationModule,
    // Uploads and product exports are linked to by absolute URLs that the file
    // provider bakes from `backend_url` and the admin renders as-is. Medusa's
    // default provider is registered without options, so it falls back to
    // http://localhost:9000/static - declaring the module here is what makes
    // those links point at the public host instead: BACKEND_URL when set, and
    // otherwise the origin ADMIN_CORS already serves the dashboard from (see
    // src/lib/public-file-url.ts).
    {
      resolve: "@medusajs/medusa/file",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/file-local",
            id: "local",
            options: {
              backend_url: resolveStaticFilesUrl(process.env),
            },
          },
        ],
      },
    },
    { resolve: "./src/modules/maxx" },
    { resolve: "./src/modules/rbac" },
    {
      resolve: "@medusajs/medusa/settings",
      options: {
        entityOverrides: {
          // Default columns of the admin Order list. The built-in set is
          // replaced here, so every column that should start visible (and the
          // order it appears in) has to be listed.
          Order: {
            defaultVisibleFields: [
              "display_id",
              "created_at",
              "customer_display",
              "customer.phone",
              "payment_status",
              "fulfillment_status",
              "total",
            ],
            defaultFieldOrdering: {
              display_id: 100,
              created_at: 200,
              customer_display: 300,
              "customer.phone": 400,
              payment_status: 500,
              fulfillment_status: 600,
              total: 700,
            },
            // Computed columns are visible by default on their own, so the
            // built-in shipping country column is re-declared here to hide it:
            // this store ships within a single country.
            computedColumns: [
              {
                // Customers sign in with a phone number and are created without
                // a name, so the full name comes from the order's shipping
                // address (the parcel recipient) with the contact details as
                // fallbacks.
                id: "customer_display",
                name: "Customer",
                renderMode: "name",
                requiredFields: [
                  "shipping_address.first_name",
                  "shipping_address.last_name",
                  "customer.email",
                ],
                optionalFields: ["customer.phone"],
                defaultVisible: true,
                description: "Order recipient name and contact information",
                category: "relationship",
                metadata: {
                  name_source: "shipping_address",
                  fallback_fields: ["customer.email", "customer.phone"],
                  empty_label_key: "customers.guest",
                  empty_label: "Guest",
                },
              },
              {
                id: "order_shipping_country_display",
                name: "Country",
                renderMode: "country_code",
                requiredFields: ["shipping_address.country_code"],
                optionalFields: [],
                defaultVisible: false,
                description: "Shipping country",
                category: "metadata",
                metadata: {
                  country_code_field: "shipping_address.country_code",
                },
              },
            ],
          },
        },
      },
    },
  ],
})
