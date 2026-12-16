import { model } from "@medusajs/framework/utils"

const SiteContent = model.define("maxx_site_content", {
  id: model.id().primaryKey(),
  key: model.text().unique(),
  content_my: model.json(),
  content_en: model.json(),
  is_published: model.boolean().default(false),
})

export default SiteContent
