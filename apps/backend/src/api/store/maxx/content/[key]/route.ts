import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isSiteContentKey } from "../../../../../lib/maxx-site-content"
import { MAXX_MODULE } from "../../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const key = req.params.key
  if (!isSiteContentKey(key)) return res.status(404).json({ code: "CONTENT_NOT_FOUND" })
  const service = req.scope.resolve(MAXX_MODULE)
  const [content] = await service.listSiteContents({ key, is_published: true }, {
    take: 1, select: ["key", "content_my", "content_en", "updated_at"],
  })
  if (!content) return res.status(404).json({ code: "CONTENT_NOT_FOUND" })
  res.json({ key, content_my: content.content_my, content_en: content.content_en, updated_at: content.updated_at })
}
