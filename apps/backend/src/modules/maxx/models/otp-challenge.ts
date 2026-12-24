import { model } from "@medusajs/framework/utils"

const OtpChallenge = model.define("maxx_otp_challenge", {
  id: model.id().primaryKey(),
  phone_number: model.text(),
  code_hash: model.text().nullable(),
  purpose: model.text(),
  attempts: model.number().default(0),
  max_attempts: model.number().default(5),
  expires_at: model.dateTime(),
  verified_at: model.dateTime().nullable(),
  is_used: model.boolean().default(false),
  ip_address: model.text().nullable(),
  device_id: model.text().nullable(),
  metadata: model.json().nullable(),
}).indexes([
  { on: ["ip_address", "created_at"], where: "deleted_at IS NULL" },
  { on: ["phone_number", "purpose", "created_at"], where: "deleted_at IS NULL" },
])

export default OtpChallenge
