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

export type PublicFileEnv = Record<string, string | undefined>

function normalizeOrigin(raw: string | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "")
}

/**
 * The value for the file provider's `backend_url` option. `BACKEND_URL` is
 * authoritative (the public origin, e.g. `https://apimedusa.winterarc.asia`);
 * the local development default follows `PORT` so a dev server on another port
 * still produces working links.
 */
export function resolveStaticFilesUrl(env: PublicFileEnv = process.env): string {
  const configured = normalizeOrigin(env.BACKEND_URL) || normalizeOrigin(env.MEDUSA_BACKEND_URL)
  const port = env.PORT?.trim() || String(LOCAL_DEV_PORT)
  const origin = configured || `http://localhost:${port}`
  return origin.endsWith(STATIC_PATH) ? origin : `${origin}${STATIC_PATH}`
}
