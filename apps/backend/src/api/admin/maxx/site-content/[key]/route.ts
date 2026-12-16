import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isSiteContentKey, validSiteContent } from "../../../../../lib/maxx-site-content"
import { upsertMaxxSiteContentWorkflow } from "../../../../../workflows/maxx/upsert-site-content"
import { requireStaff } from "../../helpers"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const key = req.params.key
  const body = (req.body ?? {}) as Record<string, unknown>
  if (!isSiteContentKey(key) || !validSiteContent(key, body.content_my) ||
      !validSiteContent(key, body.content_en) || typeof body.is_published !== "boolean") {
    return res.status(400).json({ code: "INVALID_SITE_CONTENT" })
  }
  const { result } = await upsertMaxxSiteContentWorkflow(req.scope).run({
    input: { key, content_my: body.content_my, content_en: body.content_en, is_published: body.is_published },
  })
  res.json({ item: result })
}
