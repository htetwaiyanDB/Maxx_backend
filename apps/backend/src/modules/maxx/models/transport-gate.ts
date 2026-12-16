import { model } from "@medusajs/framework/utils"

const TransportGate = model.define("maxx_transport_gate", {
  id: model.id().primaryKey(),
  code: model.text().unique(),
  company_name: model.text(),
  gate_name: model.text(),
  region: model.text(),
  township: model.text().nullable(),
  contact_phone: model.text().nullable(),
  is_active: model.boolean().default(true),
})

export default TransportGate
