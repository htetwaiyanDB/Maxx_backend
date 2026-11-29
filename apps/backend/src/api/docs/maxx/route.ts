import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export const AUTHENTICATE = false

export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.type("html").send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MaxX API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <p style="font: 14px Arial; margin: 16px 24px">Export API spec: <a href="/docs/maxx/export?format=json">JSON</a> · <a href="/docs/maxx/openapi/yaml">YAML</a> · <a href="/docs/maxx/export?format=csv">CSV endpoint list</a></p>
    <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
    <script>SwaggerUIBundle({ url: "/docs/maxx/openapi", dom_id: "#swagger-ui", persistAuthorization: true })</script>
  </body>
</html>`)
}
