import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { siteContentKeys } from "../../../../lib/maxx-site-content"
import { MAXX_MODULE } from "../../../../modules/maxx"
import { requireStaff } from "../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const service = req.scope.resolve(MAXX_MODULE)
  const items = await service.listSiteContents({}, { take: 20, select: ["id", "key", "content_my", "content_en", "is_published", "updated_at"] })
  res.json({ keys: siteContentKeys, items })
}
