import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { GET as getOpenApi } from "../route"

export const AUTHENTICATE = false

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const chunks: string[] = []
  const response = {
    json: (document: Record<string, any>) => chunks.push(JSON.stringify(document)),
  }
  await getOpenApi(req, response as unknown as MedusaResponse)
  const document = JSON.parse(chunks[0])
  res.type("text/yaml; charset=utf-8").send(toYaml(document))
}

function toYaml(value: unknown, indent = 0): string {
  const pad = " ".repeat(indent)
  if (Array.isArray(value)) {
    return value.map((item) => `${pad}- ${isObject(item) || Array.isArray(item) ? `\n${toYaml(item, indent + 2)}` : scalar(item)}`).join("\n")
  }
  if (isObject(value)) {
    return Object.entries(value).map(([key, item]) => {
      const safeKey = /^[a-zA-Z_][\w.-]*$/.test(key) ? key : JSON.stringify(key)
      if (isObject(item) || Array.isArray(item)) return `${pad}${safeKey}:\n${toYaml(item, indent + 2)}`
      return `${pad}${safeKey}: ${scalar(item)}`
    }).join("\n")
  }
  return `${pad}${scalar(value)}`
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function scalar(value: unknown): string {
  if (value === null) return "null"
  if (typeof value === "string") return JSON.stringify(value)
  return String(value)
}
