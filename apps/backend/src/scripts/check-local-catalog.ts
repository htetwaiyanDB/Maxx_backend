import type { ExecArgs } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { writeFileSync } from "node:fs"
import { basename } from "node:path"

const base = "http://localhost:9000"
const origin = "http://localhost:5173"

export default async function checkLocalCatalog({ container }: ExecArgs) {
  const apiKeys = container.resolve(Modules.API_KEY)
  const keys = await apiKeys.listApiKeys({ type: "publishable" }, { take: 100 })
  const candidates = keys.filter((key) => key.token && !key.revoked_at)
  if (!candidates.length) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "No active local publishable API key was found")
  }

  const paths = ["/store/maxx/catalog/options", "/store/maxx/catalog?limit=1&offset=0"]
  for (const path of paths) {
    const preflight = await fetch(`${base}${path}`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "x-publishable-api-key",
      },
    })
    if (preflight.status !== 204 || preflight.headers.get("access-control-allow-origin") !== origin) {
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,
        `${path} preflight failed: HTTP ${preflight.status}`)
    }
  }

  let lastError = ""
  for (const key of candidates) {
    const headers = { Origin: origin, "x-publishable-api-key": key.token }
    const optionsResponse = await fetch(`${base}${paths[0]}`, { headers })
    if (!optionsResponse.ok) {
      const body = await optionsResponse.json().catch(() => ({})) as { code?: string; message?: string }
      lastError = `${optionsResponse.status} ${body.code ?? body.message ?? ""}`
      continue
    }
    const catalogResponse = await fetch(`${base}${paths[1]}`, { headers })
    const body = await catalogResponse.json().catch(() => ({})) as { code?: string; count?: number }
    if (!catalogResponse.ok) {
      lastError = `${catalogResponse.status} ${body.code ?? ""}`
      continue
    }
    console.log(`Local CORS preflight: OK for ${origin}`)
    console.log(`Local catalog options: HTTP ${optionsResponse.status}`)
    console.log(`Local catalog: HTTP ${catalogResponse.status}, ${body.count ?? 0} products`)
    console.log(`Local publishable key ID: ${key.id}`)
    const localEnvPath = process.env.MAXX_LOCAL_STOREFRONT_ENV_PATH
    if (localEnvPath) {
      if (basename(localEnvPath) !== ".env.local") {
        throw new MedusaError(MedusaError.Types.INVALID_DATA,
          "MAXX_LOCAL_STOREFRONT_ENV_PATH must name a .env.local file")
      }
      writeFileSync(localEnvPath,
        `VITE_MEDUSA_BACKEND_URL=${base}\nVITE_MEDUSA_PUBLISHABLE_KEY=${key.token}\n`,
        { flag: "wx", mode: 0o600 }
      )
      console.log("Created local storefront .env.local without printing its key")
    }
    return
  }
  throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,
    `No local publishable key passed catalog checks: ${lastError}`)
}
