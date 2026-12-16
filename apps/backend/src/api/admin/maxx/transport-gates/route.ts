import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listMerchandising, mutateMerchandising } from "../merchandising"

export const GET = (req: MedusaRequest, res: MedusaResponse) => listMerchandising(req, res, "transport")
export const POST = (req: MedusaRequest, res: MedusaResponse) => mutateMerchandising(req, res, "transport")
