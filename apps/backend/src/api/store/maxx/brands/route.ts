import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const maxx = req.scope.resolve(MAXX_MODULE)
  const brands = []
  const take = 100
  for (let skip = 0; ; skip += take) {
    const page = await maxx.listMotorcycleBrands(
      { is_active: true },
      { take, skip, order: { sort_order: "ASC", slug: "ASC" } }
    )
    brands.push(...page)
    if (page.length < take) break
  }
  res.json({ brands })
}
