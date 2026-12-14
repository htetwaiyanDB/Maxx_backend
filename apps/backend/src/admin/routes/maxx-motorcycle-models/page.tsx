import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Badge, Button, Container, Drawer, FocusModal, Input, Label, Select, Switch, Table, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { useCustomRbacAccess } from "../../lib/use-custom-rbac-access"

type Brand = { id: string; name: string; is_active: boolean }
type Model = {
  id: string
  brand_id: string
  name: string
  name_my: string | null
  name_en: string | null
  model_year: number | null
  trim: string | null
  variant: string | null
  is_active: boolean
}
type ModelForm = {
  brand_id: string
  name: string
  name_my: string
  name_en: string
  model_year: string
  trim: string
  variant: string
  is_active: boolean
}

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })
const emptyForm: ModelForm = {
  brand_id: "", name: "", name_my: "", name_en: "", model_year: "", trim: "", variant: "", is_active: true,
}

function formFromModel(model: Model): ModelForm {
  return {
    brand_id: model.brand_id,
    name: model.name,
    name_my: model.name_my ?? "",
    name_en: model.name_en ?? "",
    model_year: model.model_year === null ? "" : String(model.model_year),
    trim: model.trim ?? "",
    variant: model.variant ?? "",
    is_active: model.is_active,
  }
}

function payload(form: ModelForm) {
  const name = form.name.trim()
  const year = form.model_year.trim()
  const modelYear = year ? Number(year) : null
  if (!form.brand_id || !name || (year && (!Number.isInteger(modelYear) || modelYear! < 1 || modelYear! > 9999))) {
    throw new Error("Select a brand, enter a model name, and use a valid whole-number year if supplied.")
  }
  return {
    brand_id: form.brand_id,
    name,
    name_my: form.name_my.trim() || null,
    name_en: form.name_en.trim() || null,
    model_year: modelYear,
    trim: form.trim.trim() || null,
    variant: form.variant.trim() || null,
    is_active: form.is_active,
  }
}

function ModelFields({ form, onChange, brands }: { form: ModelForm; onChange: (form: ModelForm) => void; brands: Brand[] }) {
  const textField = (key: "name" | "name_my" | "name_en" | "model_year" | "trim" | "variant", label: string) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={`model-${key}`}>{label}</Label>
      <Input
        id={`model-${key}`}
        value={form[key]}
        type={key === "model_year" ? "number" : "text"}
        onChange={(event) => onChange({ ...form, [key]: event.target.value })}
        required={key === "name"}
      />
    </div>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="model-brand">Brand</Label>
        <Select value={form.brand_id || undefined} onValueChange={(brand_id) => onChange({ ...form, brand_id })}>
          <Select.Trigger id="model-brand"><Select.Value placeholder="Select a brand" /></Select.Trigger>
          <Select.Content>
            {brands.map((brand) => <Select.Item key={brand.id} value={brand.id}>{brand.name}{brand.is_active ? "" : " (inactive)"}</Select.Item>)}
          </Select.Content>
        </Select>
      </div>
      {textField("name", "Model name")}
      <div className="grid gap-4 sm:grid-cols-2">
        {textField("name_my", "Myanmar name (optional)")}
        {textField("name_en", "English name (optional)")}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {textField("model_year", "Model year (optional)")}
        {textField("trim", "Trim (optional)")}
        {textField("variant", "Variant (optional)")}
      </div>
      <div className="flex min-h-11 items-center gap-3 border-t border-ui-border-base pt-3">
        <Switch id="model-is-active" checked={form.is_active} onCheckedChange={(checked) => onChange({ ...form, is_active: checked })} />
        <Label htmlFor="model-is-active">Show in Finder</Label>
      </div>
      <Text size="small" className="text-ui-fg-subtle">A model appears only when both it and its brand are active. Adding a model does not confirm product fitment.</Text>
    </div>
  )
}

const MotorcycleModelsPage = () => {
  const queryClient = useQueryClient()
  const canWrite = useCustomRbacAccess("motorcycle-models:write")
  const [search, setSearch] = useState("")
  const [brandFilter, setBrandFilter] = useState("all")
  const [showInactive, setShowInactive] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Model | null>(null)
  const [form, setForm] = useState<ModelForm>(emptyForm)
  const [formError, setFormError] = useState("")

  const brandQuery = useQuery({
    queryKey: ["maxx-motorcycle-brands"],
    queryFn: () => sdk.client.fetch<{ brands: Brand[] }>("/admin/maxx/motorcycle-brands"),
  })
  const modelQuery = useQuery({
    queryKey: ["maxx-motorcycle-models"],
    queryFn: () => sdk.client.fetch<{ models: Model[] }>("/admin/maxx/motorcycle-models"),
  })
  const brands = brandQuery.data?.brands ?? []
  const brandById = new Map(brands.map((brand) => [brand.id, brand]))

  const save = useMutation({
    mutationFn: ({ id, values }: { id?: string; values: ReturnType<typeof payload> }) => sdk.client.fetch(
      id ? `/admin/maxx/motorcycle-models/${encodeURIComponent(id)}` : "/admin/maxx/motorcycle-models",
      { method: id ? "PATCH" : "POST", body: values }
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-models"] })
      setCreateOpen(false)
      setEditing(null)
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not save model"),
  })
  const archive = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/maxx/motorcycle-models/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-models"] })
      setEditing(null)
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not archive model"),
  })
  const reactivate = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/maxx/motorcycle-models/${encodeURIComponent(id)}`, { method: "PATCH", body: { is_active: true } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-models"] })
      setEditing(null)
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not reactivate model"),
  })

  const models = (modelQuery.data?.models ?? []).filter((model) => {
    const brand = brandById.get(model.brand_id)
    const visible = model.is_active && brand?.is_active
    return (showInactive || visible) && (brandFilter === "all" || model.brand_id === brandFilter) &&
      `${model.name} ${model.name_my ?? ""} ${model.name_en ?? ""} ${brand?.name ?? ""} ${model.trim ?? ""} ${model.variant ?? ""}`.toLowerCase().includes(search.toLowerCase())
  })

  function submit(event: FormEvent, id?: string) {
    event.preventDefault()
    setFormError("")
    try { save.mutate({ id, values: payload(form) }) }
    catch (cause) { setFormError(cause instanceof Error ? cause.message : "Invalid model") }
  }

  function startCreate() {
    setForm({ ...emptyForm, brand_id: brandFilter === "all" ? "" : brandFilter })
    setFormError("")
    setCreateOpen(true)
  }

  function startEdit(model: Model) {
    setForm(formFromModel(model))
    setFormError("")
    setEditing(model)
  }

  return (
    <Container className="p-0">
      <div className="flex items-center justify-between gap-3 px-6 py-4">
        <div>
          <Text size="large" weight="plus">Models</Text>
          <Text size="small" className="text-ui-fg-subtle">Manage motorcycle models shown in the storefront Finder.</Text>
        </div>
        {canWrite && <Button size="small" disabled={!brands.length} onClick={startCreate}>Add model</Button>}
      </div>
      {!brandQuery.isLoading && !brands.length && !brandQuery.error && <Alert variant="info" className="mx-6 mb-4">Add a brand before creating a model.</Alert>}
      {(brandQuery.error || modelQuery.error) && <Alert variant="error" className="mx-6 mb-4">Could not load models. This page requires a MaxX admin staff account.</Alert>}
      {!modelQuery.isLoading && !modelQuery.error && <Text size="small" className="block px-6 pb-3 text-ui-fg-subtle">{models.length} of {modelQuery.data?.models.length ?? 0} models shown</Text>}
      <div className="flex flex-wrap items-center gap-3 border-t border-ui-border-base px-6 py-4">
        <Input aria-label="Search models" placeholder="Search models" value={search} onChange={(event) => setSearch(event.target.value)} />
        <Select value={brandFilter} onValueChange={setBrandFilter}>
          <Select.Trigger aria-label="Filter by brand" className="w-40"><Select.Value /></Select.Trigger>
          <Select.Content>
            <Select.Item value="all">All brands</Select.Item>
            {brands.map((brand) => <Select.Item key={brand.id} value={brand.id}>{brand.name}</Select.Item>)}
          </Select.Content>
        </Select>
        <label className="flex shrink-0 items-center gap-2">
          <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
          <Text size="small">Show inactive</Text>
        </label>
      </div>
      {modelQuery.isLoading ? <Text size="small" className="block px-6 py-4">Loading models...</Text> : (
        <Table>
          <Table.Header><Table.Row><Table.HeaderCell>Model</Table.HeaderCell><Table.HeaderCell>Brand</Table.HeaderCell><Table.HeaderCell>Year / trim</Table.HeaderCell><Table.HeaderCell>Finder</Table.HeaderCell>{canWrite && <Table.HeaderCell>Action</Table.HeaderCell>}</Table.Row></Table.Header>
          <Table.Body>
            {models.map((model) => {
              const brand = brandById.get(model.brand_id)
              const visible = model.is_active && brand?.is_active
              return <Table.Row key={model.id}>
                <Table.Cell><Text size="small" weight="plus">{model.name}</Text>{model.name_my && <Text size="small" className="text-ui-fg-subtle">{model.name_my}</Text>}</Table.Cell>
                <Table.Cell><Text size="small">{brand?.name ?? "Unknown brand"}</Text></Table.Cell>
                <Table.Cell><Text size="small">{[model.model_year, model.trim, model.variant].filter(Boolean).join(" · ") || "—"}</Text></Table.Cell>
                <Table.Cell><Badge color={visible ? "green" : "grey"}>{visible ? "Active" : !model.is_active ? "Inactive" : "Brand inactive"}</Badge></Table.Cell>
                {canWrite && <Table.Cell><Button size="small" variant="secondary" onClick={() => startEdit(model)}>Edit</Button></Table.Cell>}
              </Table.Row>
            })}
          </Table.Body>
        </Table>
      )}
      {!modelQuery.isLoading && !modelQuery.error && !models.length && <Text size="small" className="block px-6 py-4 text-ui-fg-subtle">No models match this view.</Text>}

      <FocusModal open={createOpen} onOpenChange={setCreateOpen}>
        <FocusModal.Content style={{ inset: 0, margin: "auto", width: "min(640px, calc(100vw - 24px))", height: "fit-content", maxHeight: "calc(100dvh - 24px)" }}>
          <FocusModal.Header><FocusModal.Title>Add model</FocusModal.Title></FocusModal.Header>
          <form onSubmit={(event) => submit(event)} className="flex min-h-0 flex-1 flex-col">
            <FocusModal.Body className="overflow-y-auto px-5 py-4"><ModelFields form={form} onChange={setForm} brands={brands} />{formError && <Alert variant="error" className="mt-4">{formError}</Alert>}</FocusModal.Body>
            <FocusModal.Footer><Button size="small" variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button><Button size="small" type="submit" disabled={save.isPending} isLoading={save.isPending}>Create model</Button></FocusModal.Footer>
          </form>
        </FocusModal.Content>
      </FocusModal>

      <Drawer open={Boolean(editing)} onOpenChange={(open) => { if (!open) setEditing(null) }}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>Edit model</Drawer.Title></Drawer.Header>
          <form onSubmit={(event) => submit(event, editing?.id)} className="flex min-h-0 flex-1 flex-col">
            <Drawer.Body className="overflow-y-auto p-6"><ModelFields form={form} onChange={setForm} brands={brands} />{formError && <Alert variant="error" className="mt-4">{formError}</Alert>}</Drawer.Body>
            <Drawer.Footer>
              {editing?.is_active && <Button size="small" variant="danger" type="button" disabled={archive.isPending || save.isPending} onClick={() => archive.mutate(editing.id)}>Archive</Button>}
              {editing && !editing.is_active && <Button size="small" variant="secondary" type="button" disabled={reactivate.isPending || save.isPending} isLoading={reactivate.isPending} onClick={() => reactivate.mutate(editing.id)}>Reactivate</Button>}
              <Button size="small" variant="secondary" type="button" onClick={() => setEditing(null)}>Cancel</Button>
              <Button size="small" type="submit" disabled={save.isPending || archive.isPending || reactivate.isPending} isLoading={save.isPending}>Save</Button>
            </Drawer.Footer>
          </form>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export const config = defineRouteConfig({ label: "Models", icon: Tag, nested: "/products", rank: 2, permissions: "motorcycle-models:read" })
export default MotorcycleModelsPage
