import { defineRouteConfig } from "@medusajs/admin-sdk"
import type { HttpTypes } from "@medusajs/framework/types"
import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Heading, Input, Label, Select, Switch, Text, Textarea } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"

type Brand = { id: string; name: string; is_active: boolean }
type Model = { id: string; brand_id: string; name: string; model_year: number | null; is_active: boolean }
type Category = { id: string; name: string; is_active: boolean }
type Fitment = { brand_id: string; model_id: string | null }
type NamedRecord = { id: string; name?: string; title?: string; value?: string }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

const MaxxCreateProductPage = ({ inModal = false }: { inModal?: boolean }) => {
  const navigate = useNavigate()
  const [step, setStep] = useState<"details" | "organize" | "variants">("details")
  const [title, setTitle] = useState("")
  const [subtitle, setSubtitle] = useState("")
  const [description, setDescription] = useState("")
  const [handle, setHandle] = useState("")
  const [thumbnail, setThumbnail] = useState("")
  const [discountable, setDiscountable] = useState(true)
  const [typeId, setTypeId] = useState("")
  const [collectionId, setCollectionId] = useState("")
  const [shippingProfileId, setShippingProfileId] = useState("")
  const [salesChannelId, setSalesChannelId] = useState("")
  const [sku, setSku] = useState("")
  const [price, setPrice] = useState("")
  const [variantTitle, setVariantTitle] = useState("Default")
  const [publish, setPublish] = useState(false)
  const [categoryId, setCategoryId] = useState("")
  const [tagId, setTagId] = useState("")
  const [brandId, setBrandId] = useState("")
  const [modelId, setModelId] = useState("")
  const [fitments, setFitments] = useState<Fitment[]>([])
  const [isUniversal, setIsUniversal] = useState(false)
  const [createdId, setCreatedId] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const brands = useQuery({
    queryKey: ["maxx-create-brands"],
    queryFn: () => sdk.client.fetch<{ brands: Brand[] }>("/admin/maxx/motorcycle-brands"),
  })
  const models = useQuery({
    queryKey: ["maxx-create-models"],
    queryFn: () => sdk.client.fetch<{ models: Model[] }>("/admin/maxx/motorcycle-models"),
  })
  const categories = useQuery({
    queryKey: ["maxx-create-categories"],
    queryFn: async () => {
      const all: Category[] = []
      for (let offset = 0; ; offset += 100) {
        const page = await sdk.admin.productCategory.list({ limit: 100, offset })
        all.push(...page.product_categories as Category[])
        if (page.product_categories.length < 100) break
      }
      return all
    },
  })
  const types = useQuery({ queryKey: ["maxx-create-types"], queryFn: async () =>
    (await sdk.admin.productType.list({ limit: 100 })).product_types as NamedRecord[] })
  const collections = useQuery({ queryKey: ["maxx-create-collections"], queryFn: async () =>
    (await sdk.admin.productCollection.list({ limit: 100 })).collections as NamedRecord[] })
  const tags = useQuery({ queryKey: ["maxx-create-tags"], queryFn: async () =>
    (await sdk.admin.productTag.list({ limit: 100 })).product_tags as NamedRecord[] })
  const shippingProfiles = useQuery({ queryKey: ["maxx-create-shipping-profiles"], queryFn: async () =>
    (await sdk.admin.shippingProfile.list({ limit: 100 })).shipping_profiles as NamedRecord[] })
  const salesChannels = useQuery({ queryKey: ["maxx-create-sales-channels"], queryFn: async () =>
    (await sdk.admin.salesChannel.list({ limit: 100 })).sales_channels as NamedRecord[] })

  const activeModels = (models.data?.models ?? []).filter((model) => model.is_active && model.brand_id === brandId)
  const addFitment = () => {
    if (!brandId) return
    const next = { brand_id: brandId, model_id: modelId || null }
    if (fitments.some((row) => row.brand_id === next.brand_id && row.model_id === next.model_id)) return
    setFitments([...fitments, next])
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const chosenChannelId = salesChannelId || (salesChannels.data?.length === 1 ? salesChannels.data[0].id : "")
    if (!title.trim() || (!fitments.length && !isUniversal) || (price && (!Number.isFinite(Number(price)) || Number(price) < 0))) {
      setError("Enter a title and fitment, and use a valid price when supplied.")
      return
    }
    if (publish && !price) {
      setError("Enter a variant price before publishing, or save as a draft.")
      return
    }
    if (publish && !chosenChannelId) {
      setError("Choose a sales channel before publishing so the storefront can find this product.")
      setStep("organize")
      return
    }
    setSaving(true)
    setError("")
    let productId = createdId
    let saveStage: "product" | "fitments" | "publish" = "product"
    try {
      if (!productId) {
        const { product } = await sdk.admin.product.create({
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          description: description.trim() || undefined,
          handle: handle.trim() || undefined,
          thumbnail: thumbnail.trim() || undefined,
          images: thumbnail.trim() ? [{ url: thumbnail.trim() }] : undefined,
          discountable,
          type_id: typeId || undefined,
          collection_id: collectionId || undefined,
          shipping_profile_id: shippingProfileId || undefined,
          sales_channels: chosenChannelId ? [{ id: chosenChannelId }] : undefined,
          categories: categoryId ? [{ id: categoryId }] : [],
          tags: tagId ? [{ id: tagId }] : [],
          metadata: { is_universal: isUniversal },
          options: [{ title: "Default option", values: ["Default option value"] }],
          variants: [{
            title: variantTitle.trim() || "Default",
            sku: sku.trim() || undefined,
            options: { "Default option": "Default option value" },
            prices: price ? [{ currency_code: "mmk", amount: Number(price) }] : [],
            manage_inventory: true,
          }],
        })
        productId = product.id
        setCreatedId(productId)
      }
      saveStage = "fitments"
      for (const fitment of fitments) {
        const existing = await sdk.client.fetch<{ compatibilities: Fitment[] }>(
          `/admin/maxx/compatibilities?product_id=${encodeURIComponent(productId)}`
        )
        if (existing.compatibilities.some((row) => row.brand_id === fitment.brand_id && row.model_id === fitment.model_id)) continue
        await sdk.client.fetch("/admin/maxx/compatibilities", {
          method: "POST",
          body: { product_id: productId, ...fitment },
        })
      }
      if (publish) {
        saveStage = "publish"
        await sdk.admin.product.update(productId, {
          status: "published" as HttpTypes.AdminUpdateProduct["status"],
        })
      }
      navigate(`/products/${productId}`)
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message.slice(0, 180) : ""
      const summary = saveStage === "publish"
        ? "The product and fitments were saved, but publishing failed. Retry or open the draft."
        : productId
          ? "The draft product was created, but a fitment could not be saved. Try again or open its product page."
          : "The product could not be created. Check the details and try again."
      setError(detail ? `${summary} ${detail}` : summary)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`mx-auto flex flex-col gap-6 ${inModal ? "max-w-none px-6 py-5" : "max-w-5xl p-6"}`}>
      {!inModal && <div className="flex items-center justify-between">
        <div>
          <Heading level="h1">Create product</Heading>
          <Text size="small" className="text-ui-fg-subtle">Details, organization, motorcycle fitment, and variants.</Text>
        </div>
        <Button asChild size="small" variant="secondary"><Link to="/products">Products</Link></Button>
      </div>}
      <div className="sticky top-0 z-10 grid grid-cols-3 gap-2 border-b border-ui-border-base bg-ui-bg-base pb-4">
        {(["details", "organize", "variants"] as const).map((name, index) =>
          <Button key={name} size="small" variant={step === name ? "secondary" : "transparent"}
            onClick={() => setStep(name)} className={step === name ? "border-ui-border-interactive" : "text-ui-fg-subtle"}>
            {index + 1}. {name[0].toUpperCase() + name.slice(1)}
          </Button>)}
      </div>
      <form onSubmit={(event) => {
        if (step !== "variants") {
          event.preventDefault()
          setStep(step === "details" ? "organize" : "variants")
        } else submit(event)
      }} className="flex flex-col gap-5 pb-2">
        {step === "details" && <>
        <div className="flex flex-col gap-2">
          <Label htmlFor="maxx-product-title">Product title</Label>
          <Input id="maxx-product-title" value={title} required disabled={Boolean(createdId)}
            onChange={(event) => setTitle(event.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="maxx-product-description">Description</Label>
          <Textarea id="maxx-product-description" value={description} disabled={Boolean(createdId)}
            onChange={(event) => setDescription(event.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2"><Label htmlFor="maxx-subtitle">Subtitle (optional)</Label>
            <Input id="maxx-subtitle" value={subtitle} disabled={Boolean(createdId)} onChange={(event) => setSubtitle(event.target.value)} /></div>
          <div className="flex flex-col gap-2"><Label htmlFor="maxx-handle">URL handle (optional)</Label>
            <Input id="maxx-handle" value={handle} disabled={Boolean(createdId)} onChange={(event) => setHandle(event.target.value)} /></div>
        </div>
        <div className="flex flex-col gap-2"><Label htmlFor="maxx-thumbnail">Image URL (optional)</Label>
          <Input id="maxx-thumbnail" type="url" value={thumbnail} disabled={Boolean(createdId)} onChange={(event) => setThumbnail(event.target.value)} />
          <Text size="small" className="text-ui-fg-subtle">Add more images from the product details page after creation.</Text>
        </div>
        </>}
        {step === "organize" && <>
        <div className="flex items-center gap-2"><Switch checked={discountable} disabled={Boolean(createdId)} onCheckedChange={setDiscountable} />
          <Text size="small">Discountable</Text></div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2"><Label>Type (optional)</Label>
            <Select value={typeId || "none"} onValueChange={(value) => setTypeId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose type" /></Select.Trigger>
              <Select.Content><Select.Item value="none">No type</Select.Item>{(types.data ?? []).map((item) =>
                <Select.Item key={item.id} value={item.id}>{item.value ?? item.name ?? item.id}</Select.Item>)}</Select.Content>
            </Select></div>
          <div className="flex flex-col gap-2"><Label>Collection (optional)</Label>
            <Select value={collectionId || "none"} onValueChange={(value) => setCollectionId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose collection" /></Select.Trigger>
              <Select.Content><Select.Item value="none">No collection</Select.Item>{(collections.data ?? []).map((item) =>
                <Select.Item key={item.id} value={item.id}>{item.title ?? item.name ?? item.id}</Select.Item>)}</Select.Content>
            </Select></div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2"><Label>Category (optional)</Label>
            <Select value={categoryId || "none"} onValueChange={(value) => setCategoryId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose category" /></Select.Trigger>
              <Select.Content><Select.Item value="none">No category</Select.Item>
                {(categories.data ?? []).filter((category) => category.is_active).map((category) =>
                  <Select.Item key={category.id} value={category.id}>{category.name}</Select.Item>)}</Select.Content>
            </Select></div>
          <div className="flex flex-col gap-2"><Label>Tag (optional)</Label>
            <Select value={tagId || "none"} onValueChange={(value) => setTagId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose tag" /></Select.Trigger>
              <Select.Content><Select.Item value="none">No tag</Select.Item>{(tags.data ?? []).map((item) =>
                <Select.Item key={item.id} value={item.id}>{item.value ?? item.name ?? item.id}</Select.Item>)}</Select.Content>
            </Select></div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2"><Label>Shipping profile (optional)</Label>
            <Select value={shippingProfileId || "none"} onValueChange={(value) => setShippingProfileId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose shipping profile" /></Select.Trigger>
              <Select.Content><Select.Item value="none">Default</Select.Item>{(shippingProfiles.data ?? []).map((item) =>
                <Select.Item key={item.id} value={item.id}>{item.name ?? item.id}</Select.Item>)}</Select.Content>
            </Select></div>
          <div className="flex flex-col gap-2"><Label>Sales channel (optional)</Label>
            <Select value={salesChannelId || (salesChannels.data?.length === 1 ? salesChannels.data[0].id : "none")}
              onValueChange={(value) => setSalesChannelId(value === "none" ? "" : value)}>
              <Select.Trigger disabled={Boolean(createdId)}><Select.Value placeholder="Choose sales channel" /></Select.Trigger>
              <Select.Content><Select.Item value="none">No sales channel</Select.Item>{(salesChannels.data ?? []).map((item) =>
                <Select.Item key={item.id} value={item.id}>{item.name ?? item.id}</Select.Item>)}</Select.Content>
            </Select>
            <Text size="small" className="text-ui-fg-subtle">The only available channel is selected automatically. Choose a channel if there are several.</Text>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Text size="small" leading="compact" weight="plus">Motorcycle fitments</Text>
          <div className="flex flex-wrap gap-2">
            <Select value={brandId || undefined} onValueChange={(value) => { setBrandId(value); setModelId("") }}>
              <Select.Trigger className="min-w-40"><Select.Value placeholder="Choose brand" /></Select.Trigger>
              <Select.Content>{(brands.data?.brands ?? []).filter((brand) => brand.is_active).map((brand) =>
                <Select.Item key={brand.id} value={brand.id}>{brand.name}</Select.Item>)}</Select.Content>
            </Select>
            <Select value={modelId || "all"} onValueChange={(value) => setModelId(value === "all" ? "" : value)}>
              <Select.Trigger className="min-w-48"><Select.Value placeholder="Choose model" /></Select.Trigger>
              <Select.Content>
                <Select.Item value="all">All models of brand</Select.Item>
                {activeModels.map((model) => <Select.Item key={model.id} value={model.id}>
                  {model.name}{model.model_year ? ` - ${model.model_year}` : ""}
                </Select.Item>)}
              </Select.Content>
            </Select>
            <Button type="button" size="small" variant="secondary" disabled={!brandId || saving}
              onClick={addFitment}>Add fitment</Button>
          </div>
          {fitments.map((fitment) => <div key={`${fitment.brand_id}:${fitment.model_id ?? "all"}`}
            className="flex items-center justify-between gap-2 rounded-md border border-ui-border-base px-3 py-2">
            <Text size="small">
              {brands.data?.brands.find((brand) => brand.id === fitment.brand_id)?.name ?? fitment.brand_id}
              {" / "}
              {fitment.model_id
                ? models.data?.models.find((model) => model.id === fitment.model_id)?.name ?? fitment.model_id
                : "All models"}
            </Text>
            <Button type="button" size="small" variant="secondary" disabled={saving || Boolean(createdId)}
              onClick={() => setFitments(fitments.filter((row) => row !== fitment))}>Remove</Button>
          </div>)}
          <Text size="small" className="text-ui-fg-subtle">
            Manage the available choices under Products → Brands and Products → Models.
          </Text>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={isUniversal} disabled={saving || Boolean(createdId)} onCheckedChange={setIsUniversal} />
          <Text size="small">Universal fitment</Text>
        </div>
        </>}
        {step === "variants" && <>
          <Text size="small" className="text-ui-fg-subtle">Set one initial variant. Add stock and more options from product details after creation.</Text>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2"><Label htmlFor="maxx-variant-title">Variant title</Label>
              <Input id="maxx-variant-title" value={variantTitle} disabled={Boolean(createdId)} onChange={(event) => setVariantTitle(event.target.value)} /></div>
            <div className="flex flex-col gap-2"><Label htmlFor="maxx-sku">SKU (optional)</Label>
              <Input id="maxx-sku" value={sku} disabled={Boolean(createdId)} onChange={(event) => setSku(event.target.value)} /></div>
          </div>
          <div className="flex flex-col gap-2"><Label htmlFor="maxx-price">Price (MMK)</Label>
            <Input id="maxx-price" type="number" min="0" step="1" value={price} disabled={Boolean(createdId)} onChange={(event) => setPrice(event.target.value)} /></div>
          <div className="flex items-center gap-2"><Switch checked={publish} disabled={Boolean(createdId)} onCheckedChange={setPublish} />
            <Text size="small">Publish after saving fitments</Text></div>
        </>}
        {(brands.isError || models.isError || categories.isError || types.isError || collections.isError || tags.isError || shippingProfiles.isError || salesChannels.isError) &&
          <Alert variant="error">Could not load the product choices. Reload this page and try again.</Alert>}
        {error && <Alert variant="error">{error}</Alert>}
        {createdId && <Button asChild type="button" size="small" variant="secondary">
          <Link to={`/products/${createdId}`}>Open created draft</Link>
        </Button>}
        <div className="sticky bottom-0 z-10 flex justify-between gap-3 border-t border-ui-border-base bg-ui-bg-base py-4">
          <Button type="button" size="small" variant="secondary" disabled={step === "details" || saving}
            onClick={() => setStep(step === "variants" ? "organize" : "details")}>Back</Button>
          {step === "variants"
            ? <Button type="submit" size="small" disabled={saving || brands.isLoading || models.isLoading || categories.isLoading || types.isLoading || collections.isLoading || tags.isLoading || shippingProfiles.isLoading || salesChannels.isLoading || brands.isError || models.isError || categories.isError || types.isError || collections.isError || tags.isError || shippingProfiles.isError || salesChannels.isError}
                isLoading={saving}>{publish ? "Create and publish" : "Save as draft"}</Button>
            : <Button type="submit" size="small">Continue</Button>}
        </div>
      </form>
    </div>
  )
}

export const config = defineRouteConfig({})
export default MaxxCreateProductPage
