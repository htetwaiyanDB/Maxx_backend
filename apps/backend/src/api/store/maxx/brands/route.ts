import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MAXX_MODULE } from "../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const maxx = req.scope.resolve(MAXX_MODULE)
  const brands = await maxx.listMotorcycleBrands({ is_active: true })
  res.json({ brands })
}
