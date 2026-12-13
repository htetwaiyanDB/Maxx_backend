import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MAXX_MODULE } from "../../../../../../modules/maxx"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const productId = req.params.id
  const keyChannels = (req as MedusaRequest & { publishable_key_context?: { sales_channel_ids: string[] } })
    .publishable_key_context?.sales_channel_ids ?? []
  if (!keyChannels.length) return res.status(400).json({ code: "SALES_CHANNEL_REQUIRED" })
  const channel = typeof req.query.sales_channel_id === "string" ? req.query.sales_channel_id.trim() : ""
  if (channel && !keyChannels.includes(channel)) return res.status(400).json({ code: "INVALID_SALES_CHANNEL" })
  if (!channel && keyChannels.length !== 1) {
    return res.status(400).json({ code: "SALES_CHANNEL_SELECTION_REQUIRED" })
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "sales_channels.id"],
    filters: { id: productId, status: "published" },
  })
  if (!data.length || !(data[0] as { sales_channels?: Array<{ id: string }> }).sales_channels
    ?.some((salesChannel) => salesChannel.id === (channel || keyChannels[0]))) {
    return res.status(404).json({ code: "PRODUCT_NOT_FOUND" })
  }

  const maxx = req.scope.resolve(MAXX_MODULE)
  const [definitions, values] = await Promise.all([
    maxx.listProductAttributeDefinitions({ is_visible: true }),
    maxx.listProductAttributeValues({ product_id: productId }),
  ])
  const byDefinition = new Map(values.map((value) => [value.definition_id, value]))
  res.json({
    product_id: productId,
    fields: definitions.sort((a, b) => a.sort_order - b.sort_order).map((definition) => {
      const value = byDefinition.get(definition.id)
      return {
        key: definition.key,
        label_my: definition.label_my,
        label_en: definition.label_en,
        field_type: definition.field_type,
        is_required: definition.is_required,
        sort_order: definition.sort_order,
        value_my: value?.value_my ?? null,
        value_en: value?.value_en ?? null,
        value: value?.value ?? null,
      }
    }),
  })
}
