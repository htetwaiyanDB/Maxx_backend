import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const modelId = typeof req.query.model_id === "string" ? req.query.model_id : undefined
  const brandId = typeof req.query.brand_id === "string" ? req.query.brand_id : undefined

  if (!modelId && !brandId) {
    return res.status(400).json({ code: "MODEL_OR_BRAND_REQUIRED" })
  }

  const maxx = req.scope.resolve(MAXX_MODULE)
  const compatibilities = await maxx.listProductCompatibilities({
    ...(modelId ? { model_id: modelId } : {}),
    ...(brandId ? { brand_id: brandId } : {}),
  })

  res.json({ compatibilities })
}
