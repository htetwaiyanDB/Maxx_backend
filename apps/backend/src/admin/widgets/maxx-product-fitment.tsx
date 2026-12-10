import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import Medusa from "@medusajs/js-sdk"
import { Button, Container, Select, Switch, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

type Brand = { id: string; name: string; is_active: boolean }
type Model = { id: string; brand_id: string; name: string; model_year: number | null; is_active: boolean }
type Fitment = { id: string; brand_id: string; model_id: string | null }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

const MaxxProductFitment = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const queryClient = useQueryClient()
  const [brandId, setBrandId] = useState("")
  const [modelId, setModelId] = useState("")
  const [error, setError] = useState("")

  const brands = useQuery({
    queryKey: ["maxx-fitment-brands"],
    queryFn: () => sdk.client.fetch<{ brands: Brand[] }>("/admin/maxx/motorcycle-brands"),
  })
  const models = useQuery({
    queryKey: ["maxx-fitment-models"],
    queryFn: () => sdk.client.fetch<{ models: Model[] }>("/admin/maxx/motorcycle-models"),
  })
  const fitments = useQuery({
    queryKey: ["maxx-product-fitments", product.id],
    queryFn: () => sdk.client.fetch<{ compatibilities: Fitment[] }>(
      `/admin/maxx/compatibilities?product_id=${encodeURIComponent(product.id)}`
    ),
  })
  const productDetails = useQuery({
    queryKey: ["maxx-product-universal", product.id],
    queryFn: () => sdk.admin.product.retrieve(product.id, { fields: "id,metadata" }),
  })
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["maxx-product-fitments", product.id] })
    queryClient.invalidateQueries({ queryKey: ["maxx-product-universal", product.id] })
  }
  const add = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/maxx/compatibilities", {
      method: "POST",
      body: { product_id: product.id, brand_id: brandId, model_id: modelId || undefined },
    }),
    onSuccess: () => { setError(""); refresh() },
    onError: () => setError("Could not save this motorcycle fitment."),
  })
  const remove = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/maxx/compatibilities/${id}`, { method: "DELETE" }),
    onSuccess: () => { setError(""); refresh() },
    onError: () => setError("Could not remove this motorcycle fitment."),
  })
  const universal = useMutation({
    mutationFn: (enabled: boolean) => sdk.client.fetch("/admin/maxx/compatibilities/universal", {
      method: "POST",
      body: { product_id: product.id, is_universal: enabled },
    }),
    onSuccess: () => { setError(""); refresh() },
    onError: () => setError("Could not update universal fitment."),
  })
  const activeModels = (models.data?.models ?? []).filter((model) => model.brand_id === brandId && model.is_active)
  const alreadyAssigned = (fitments.data?.compatibilities ?? []).some((fitment) =>
    fitment.brand_id === brandId && fitment.model_id === (modelId || null)
  )
  const isLoading = brands.isLoading || models.isLoading || fitments.isLoading || productDetails.isLoading
  const lookupBrand = (id: string) => brands.data?.brands.find((brand) => brand.id === id)?.name ?? id
  const lookupModel = (id: string | null) => id
    ? models.data?.models.find((model) => model.id === id)?.name ?? id
    : "All models of this brand"

  return (
    <Container className="flex flex-col gap-4 px-6 py-4">
      <div>
        <Text size="small" leading="compact" weight="plus">Motorcycle fitment</Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          Assign each compatible brand and model. Add another row for another motorcycle.
        </Text>
      </div>
      {isLoading ? <Text size="small">Loading motorcycle fitments...</Text> : <>
        {(fitments.data?.compatibilities ?? []).map((fitment) => (
          <div key={fitment.id} className="flex items-center justify-between gap-2">
            <Text size="small">{lookupBrand(fitment.brand_id)} · {lookupModel(fitment.model_id)}</Text>
            <Button size="small" variant="secondary" disabled={remove.isPending}
              onClick={() => remove.mutate(fitment.id)}>Remove</Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Select value={brandId || undefined} onValueChange={(value) => { setBrandId(value); setModelId("") }}>
            <Select.Trigger className="min-w-40"><Select.Value placeholder="Choose brand" /></Select.Trigger>
            <Select.Content>{(brands.data?.brands ?? []).filter((brand) => brand.is_active).map((brand) =>
              <Select.Item key={brand.id} value={brand.id}>{brand.name}</Select.Item>)}</Select.Content>
          </Select>
          <Select value={modelId || "all"} onValueChange={(value) => setModelId(value === "all" ? "" : value)}>
            <Select.Trigger className="min-w-48"><Select.Value placeholder="Choose model" /></Select.Trigger>
            <Select.Content>
              <Select.Item value="all">All models</Select.Item>
              {activeModels.map((model) => <Select.Item key={model.id} value={model.id}>
                {model.name}{model.model_year ? ` - ${model.model_year}` : ""}
              </Select.Item>)}
            </Select.Content>
          </Select>
          <Button size="small" disabled={!brandId || alreadyAssigned || add.isPending} isLoading={add.isPending}
            onClick={() => add.mutate()}>Add fitment</Button>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={productDetails.data?.product.metadata?.is_universal === true}
            disabled={universal.isPending} onCheckedChange={(value) => universal.mutate(value)} />
          <Text size="small">Universal fitment</Text>
        </div>
      </>}
      {error && <Text size="small" className="text-ui-fg-error">{error}</Text>}
      <Text size="small" className="text-ui-fg-subtle">
        Need another brand or model? Add it under Products → Brands or Products → Models, then return here.
      </Text>
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "product.details", id: "maxx-product-fitment" })
export default MaxxProductFitment
