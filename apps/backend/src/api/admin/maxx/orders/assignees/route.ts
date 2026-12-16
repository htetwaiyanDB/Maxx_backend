import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { requireStaff } from "../../helpers"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireStaff(req, res)) return
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : ""
  const service = req.scope.resolve(Modules.USER)
  const [users, count] = await service.listAndCountUsers(q ? { q } : {}, {
    take: 30, skip: 0, select: ["id", "email", "first_name", "last_name"], order: { email: "ASC" },
  })
  res.json({ users, count })
}
