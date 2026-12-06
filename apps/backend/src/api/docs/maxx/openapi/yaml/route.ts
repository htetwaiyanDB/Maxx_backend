import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { maxxOpenApiSpec } from "../route"

export const AUTHENTICATE = false

export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.type("text/yaml; charset=utf-8").send(toYaml(maxxOpenApiSpec()))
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
