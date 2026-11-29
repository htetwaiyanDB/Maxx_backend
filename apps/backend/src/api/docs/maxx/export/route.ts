import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export const AUTHENTICATE = false

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const format = typeof req.query.format === "string" ? req.query.format.toLowerCase() : "json"
  const specUrl = `${req.protocol}://${req.get("host")}/docs/maxx/openapi`
  const response = await fetch(specUrl)
  if (!response.ok) return res.status(502).json({ code: "OPENAPI_SPEC_UNAVAILABLE" })
  const spec = await response.json() as Record<string, any>

  if (format === "json") {
    res.setHeader("content-disposition", "attachment; filename=maxx-openapi.json")
    return res.json(spec)
  }

  if (format === "csv") {
    const quote = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`
    const rows = [["method", "path", "operation_id", "summary", "authentication", "parameters", "request_body", "responses"]]
    for (const [path, methods] of Object.entries(spec.paths ?? {})) {
      for (const [method, operation] of Object.entries(methods as Record<string, Record<string, any>>)) {
        rows.push([
          method.toUpperCase(),
          path,
          operation.operationId,
          operation.summary,
          (operation.security ?? []).flatMap((scheme: Record<string, unknown>) => Object.keys(scheme)).join("|"),
          JSON.stringify(operation.parameters ?? []),
          JSON.stringify(operation.requestBody ?? null),
          JSON.stringify(operation.responses ?? {}),
        ])
      }
    }
    res.setHeader("content-type", "text/csv; charset=utf-8")
    res.setHeader("content-disposition", "attachment; filename=maxx-api-endpoints.csv")
    return res.send(`\uFEFF${rows.map((row) => row.map(quote).join(",")).join("\r\n")}`)
  }

  return res.status(400).json({ code: "UNSUPPORTED_FORMAT", supported: ["json", "csv"] })
}
