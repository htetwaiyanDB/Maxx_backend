import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listMerchandising, mutateMerchandising } from "../merchandising"

export const GET = (req: MedusaRequest, res: MedusaResponse) => listMerchandising(req, res, "attribute")
export const POST = (req: MedusaRequest, res: MedusaResponse) => mutateMerchandising(req, res, "attribute")
