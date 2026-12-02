/**
 * The public URL prefix the file provider bakes into every file it stores.
 *
 * `@medusajs/file-local` builds a file URL as `new URL(backend_url) + fileKey`,
 * and Medusa registers that provider without options, so its `backend_url` is
 * the hardcoded `http://localhost:9000/static`. The admin renders the resulting
 * absolute URL verbatim (product export downloads, product images, payment
 * proofs), so an unset value sends every browser to the developer's machine once
 * the backend is deployed.
 *
 * The prefix must end with `/static`: that is the path the upload directory is
 * served from, by the Node static handler in development and by nginx
 * (`deploy/nginx/*.conf`) in production.
 */

const LOCAL_DEV_PORT = 9000
const STATIC_PATH = "/static"

/** Hosts that only mean anything on the machine that wrote the URL. */
const LOOPBACK_HOSTS = ["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"]

export type PublicFileEnv = Record<string, string | undefined>

function normalizeOrigin(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "")
}

/** Parses an absolute http(s) URL, or null for anything else. */
function parseUrl(raw: string | undefined): URL | null {
  const value = normalizeOrigin(raw)
  if (!value) {
    return null
  }
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/** True when the value is an absolute URL that resolves to the local machine. */
export function isLoopbackUrl(raw: string | undefined): boolean {
  const url = parseUrl(raw)
  return url ? LOOPBACK_HOSTS.includes(url.hostname) : false
}

/** The origins listed in a comma-separated CORS value (`ADMIN_CORS` and friends). */
function corsOrigins(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean)
}

/**
 * The public origin of this backend - the host a browser reaches it on.
 *
 * `BACKEND_URL` (or the older `MEDUSA_BACKEND_URL`) wins. When it is unset, the
 * origins the HTTP configuration already allows are used instead: `ADMIN_CORS`
 * holds the dashboard's public address, so it describes this backend from the
 * outside just as well, and a server whose `.env` predates `BACKEND_URL` still
 * produces working links. `.env.template` ships
 * `BACKEND_URL=http://localhost:9000` for development; that value is correct
 * there and is kept, while production treats it as unset because a browser
 * resolves it to the visitor's own machine.
 */
export function resolvePublicOrigin(env: PublicFileEnv = process.env): string {
  const configured = normalizeOrigin(env.BACKEND_URL) || normalizeOrigin(env.MEDUSA_BACKEND_URL)
  const production = env.NODE_ENV?.trim() === "production"

  if (configured && !(production && isLoopbackUrl(configured))) {
    return configured
  }

  const allowed = [
    ...corsOrigins(env.ADMIN_CORS),
    ...corsOrigins(env.STORE_CORS),
    ...corsOrigins(env.AUTH_CORS),
  ].find((origin) => !isLoopbackUrl(origin))

  if (allowed) {
    return allowed
  }

  const port = env.PORT?.trim() || String(LOCAL_DEV_PORT)
  return configured || `http://localhost:${port}`
}

/**
 * The value for the file provider's `backend_url` option: the public origin plus
 * `/static`, the path the upload directory is served from - the Node static
 * handler in development, nginx in production.
 */
export function resolveStaticFilesUrl(env: PublicFileEnv = process.env): string {
  const origin = resolvePublicOrigin(env)
  return origin.endsWith(STATIC_PATH) ? origin : `${origin}${STATIC_PATH}`
}

/**
 * Repoints a file URL that was stored while the provider still resolved a
 * loopback origin at the current public one.
 *
 * Only the origin is replaced: the key after `/static/` is the file the provider
 * actually wrote, so it has to survive untouched. Anything that is not a
 * loopback URL is returned as-is, and a loopback prefix is never a valid
 * replacement, which keeps this safe to run on every boot and on every row.
 */
export function rewriteLoopbackUrl(
  storedUrl: string | undefined,
  staticFilesUrl: string
): string | undefined {
  if (!storedUrl || !isLoopbackUrl(storedUrl) || isLoopbackUrl(staticFilesUrl)) {
    return storedUrl
  }

  const stored = parseUrl(storedUrl)
  const prefix = normalizeOrigin(staticFilesUrl)
  const path = stored?.pathname ?? ""
  const key = path.startsWith(`${STATIC_PATH}/`) ? path.slice(STATIC_PATH.length + 1) : ""

  return key ? `${prefix}/${key}` : storedUrl
}
