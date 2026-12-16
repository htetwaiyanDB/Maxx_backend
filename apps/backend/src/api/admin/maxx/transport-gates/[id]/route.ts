import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { mutateMerchandising } from "../../merchandising"

export const PATCH = (req: MedusaRequest, res: MedusaResponse) => mutateMerchandising(req, res, "transport", req.params.id)
