import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import Medusa from "@medusajs/js-sdk"
import { Button, Container, Input, Select, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useCustomRbacAccess } from "../lib/use-custom-rbac-access"

type Definition = { id: string; key: string; label_my: string; label_en: string | null; field_type: string; is_visible: boolean }
type AttributeValue = { definition_id: string; value_my: string | null; value_en: string | null }
type Data = { definitions: Definition[]; values: AttributeValue[] }
const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

const MaxxProductAttributes = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const canWrite = useCustomRbacAccess("products:write")
  const queryClient = useQueryClient()
  const [form, setForm] = useState<Record<string, { my: string; en: string }>>({})
  const { data, isLoading, error } = useQuery({
    queryKey: ["maxx-product-attributes", product.id],
    queryFn: () => sdk.client.fetch<Data>(`/admin/maxx/products/${encodeURIComponent(product.id)}/attributes`),
  })
  useEffect(() => {
    if (!data) return
    const values = new Map(data.values.map((item) => [item.definition_id, item]))
    setForm(Object.fromEntries(data.definitions.map((definition) => [definition.id, {
      my: values.get(definition.id)?.value_my ?? "",
      en: values.get(definition.id)?.value_en ?? "",
    }])))
  }, [data])
  const save = useMutation({
    mutationFn: (definitionId: string) => sdk.client.fetch(`/admin/maxx/products/${encodeURIComponent(product.id)}/attributes`, {
      method: "POST",
      body: { definition_id: definitionId, value_my: form[definitionId]?.my || null, value_en: form[definitionId]?.en || null },
    }),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["maxx-product-attributes", product.id] }),
  })
  return <Container className="flex flex-col gap-4 px-6 py-4">
    <div><Text size="small" weight="plus">Product attributes</Text><Text size="small" className="text-ui-fg-subtle">Values shown on this product's storefront page.</Text></div>
    {isLoading && <Text size="small">Loading...</Text>}
    {error && <Text size="small" className="text-ui-fg-error">Could not load attributes.</Text>}
    {data?.definitions.map((definition) => <div key={definition.id} className="flex flex-col gap-2 border-t border-ui-border-base pt-3">
      <Text size="small" weight="plus">{definition.label_en || definition.label_my} ({definition.field_type})</Text>
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label={`${definition.key} Myanmar value`} placeholder="Myanmar value" value={form[definition.id]?.my ?? ""}
          disabled={!canWrite} onChange={(event) => setForm({ ...form, [definition.id]: { my: event.target.value, en: form[definition.id]?.en ?? "" } })} />
        {definition.field_type === "boolean" ? <Select value={form[definition.id]?.en || "unset"} disabled={!canWrite}
          onValueChange={(value) => setForm({ ...form, [definition.id]: { my: form[definition.id]?.my ?? "", en: value === "unset" ? "" : value } })}>
          <Select.Trigger className="w-32"><Select.Value /></Select.Trigger><Select.Content><Select.Item value="unset">Unset</Select.Item><Select.Item value="true">True</Select.Item><Select.Item value="false">False</Select.Item></Select.Content>
        </Select> : <Input aria-label={`${definition.key} English value`} placeholder="English value" value={form[definition.id]?.en ?? ""}
          type={definition.field_type === "number" ? "number" : "text"} disabled={!canWrite}
          onChange={(event) => setForm({ ...form, [definition.id]: { my: form[definition.id]?.my ?? "", en: event.target.value } })} />}
        {canWrite && <Button size="small" variant="secondary" disabled={save.isPending} onClick={() => save.mutate(definition.id)}>Save</Button>}
      </div>
    </div>)}
    {save.error && <Text size="small" className="text-ui-fg-error">Could not save attribute value.</Text>}
  </Container>
}

export const config = defineWidgetConfig({ zone: "product.details", id: "maxx-product-attributes" })
export default MaxxProductAttributes
