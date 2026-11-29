import { model } from "@medusajs/framework/utils"

const MaxxAuditEvent = model.define("maxx_audit_event", {
  id: model.id().primaryKey(),
  entity_type: model.text(),
  entity_id: model.text(),
  action: model.text(),
  actor_id: model.text().nullable(),
  metadata: model.json().nullable(),
})

export default MaxxAuditEvent
