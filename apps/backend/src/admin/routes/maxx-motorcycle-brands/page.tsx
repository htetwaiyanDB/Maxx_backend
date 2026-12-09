import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Badge, Button, Container, Drawer, FocusModal, Input, Label, Table, Text } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"

type Brand = {
  id: string
  name: string
  name_my: string | null
  name_en: string | null
  slug: string
  sort_order: number
  is_active: boolean
}

type BrandForm = {
  name: string
  name_my: string
  name_en: string
  slug: string
  sort_order: string
  is_active: boolean
}

const sdk = new Medusa({
  baseUrl: "/",
  debug: false,
  auth: { type: "session" },
})
const emptyForm: BrandForm = { name: "", name_my: "", name_en: "", slug: "", sort_order: "0", is_active: true }

function brandForm(brand: Brand): BrandForm {
  return {
    name: brand.name,
    name_my: brand.name_my ?? "",
    name_en: brand.name_en ?? "",
    slug: brand.slug,
    sort_order: String(brand.sort_order),
    is_active: brand.is_active,
  }
}

function payload(form: BrandForm) {
  const name = form.name.trim()
  const slug = form.slug.trim().toLowerCase()
  const sortOrder = Number(form.sort_order)
  if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !Number.isInteger(sortOrder)) {
    throw new Error("Enter a name, a lowercase slug, and a whole-number sort order.")
  }
  return {
    name,
    slug,
    name_my: form.name_my.trim() || null,
    name_en: form.name_en.trim() || null,
    sort_order: sortOrder,
    is_active: form.is_active,
  }
}

function BrandFields({ form, onChange }: { form: BrandForm; onChange: (form: BrandForm) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {(["name", "slug", "name_my", "name_en", "sort_order"] as const).map((field) => (
        <div key={field} className="flex flex-col gap-1">
          <Label htmlFor={`brand-${field}`}>{({ name: "Brand name", slug: "Slug", name_my: "Myanmar name", name_en: "English name", sort_order: "Sort order" })[field]}</Label>
          <Input
            id={`brand-${field}`}
            value={form[field]}
            type={field === "sort_order" ? "number" : "text"}
            onChange={(event) => onChange({ ...form, [field]: event.target.value })}
            required={field === "name" || field === "slug" || field === "sort_order"}
          />
        </div>
      ))}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={form.is_active} onChange={(event) => onChange({ ...form, is_active: event.target.checked })} />
        <Text size="small">Show in Finder</Text>
      </label>
      <Text size="small" className="text-ui-fg-subtle">Only active brands appear in the storefront. Brand names do not imply product fitment.</Text>
    </div>
  )
}

const MotorcycleBrandsPage = () => {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const [showInactive, setShowInactive] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Brand | null>(null)
  const [form, setForm] = useState<BrandForm>(emptyForm)
  const [formError, setFormError] = useState("")
  const { data, isLoading, error } = useQuery({
    queryKey: ["maxx-motorcycle-brands"],
    queryFn: () => sdk.client.fetch<{ brands: Brand[] }>("/admin/maxx/motorcycle-brands"),
  })
  const save = useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: ReturnType<typeof payload> }) => {
      return sdk.client.fetch(id ? `/admin/maxx/motorcycle-brands/${encodeURIComponent(id)}` : "/admin/maxx/motorcycle-brands", {
        method: id ? "PATCH" : "POST",
        body: values,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-brands"] })
      setCreateOpen(false)
      setEditing(null)
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not save brand"),
  })
  const archive = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/maxx/motorcycle-brands/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-brands"] })
      setEditing(null)
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not archive brand"),
  })
  const reactivate = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/maxx/motorcycle-brands/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { is_active: true },
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-motorcycle-brands"] })
      setEditing(null)
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not reactivate brand"),
  })

  const brands = (data?.brands ?? []).filter((brand) =>
    (showInactive || brand.is_active) &&
    `${brand.name} ${brand.name_my ?? ""} ${brand.name_en ?? ""} ${brand.slug}`.toLowerCase().includes(search.toLowerCase())
  )

  function submit(event: FormEvent, id?: string) {
    event.preventDefault()
    setFormError("")
    try { save.mutate({ id, values: payload(form) }) }
    catch (cause) { setFormError(cause instanceof Error ? cause.message : "Invalid brand") }
  }

  function startCreate() {
    setForm(emptyForm)
    setFormError("")
    setCreateOpen(true)
  }

  function startEdit(brand: Brand) {
    setForm(brandForm(brand))
    setFormError("")
    setEditing(brand)
  }

  return (
    <Container className="p-0">
      <div className="flex items-center justify-between gap-3 px-6 py-4">
        <div>
          <Text size="large" weight="plus">Motorcycle brands</Text>
          <Text size="small" className="text-ui-fg-subtle">Manage the brands shown in the storefront Finder.</Text>
        </div>
        <Button size="small" onClick={startCreate}>Add brand</Button>
      </div>
      {!isLoading && !error && <Text size="small" className="block px-6 pb-3 text-ui-fg-subtle">{brands.length} of {data?.brands.length ?? 0} brands shown</Text>}
      <div className="flex items-center gap-3 border-t border-ui-border-base px-6 py-4">
        <Input aria-label="Search brands" placeholder="Search brands" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="flex shrink-0 items-center gap-2">
          <input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} />
          <Text size="small">Show inactive</Text>
        </label>
      </div>
      {error && <Alert variant="error" className="mx-6 mb-4">Could not load brands. This page requires a MaxX admin staff account.</Alert>}
      {isLoading ? <Text size="small" className="px-6 py-4">Loading brands...</Text> : (
        <Table>
          <Table.Header><Table.Row><Table.HeaderCell>Name</Table.HeaderCell><Table.HeaderCell>Slug</Table.HeaderCell><Table.HeaderCell>Finder</Table.HeaderCell><Table.HeaderCell>Order</Table.HeaderCell><Table.HeaderCell>Action</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>
            {brands.map((brand) => (
              <Table.Row key={brand.id}>
                <Table.Cell><Text size="small" weight="plus">{brand.name}</Text>{brand.name_my && <Text size="small" className="text-ui-fg-subtle">{brand.name_my}</Text>}</Table.Cell>
                <Table.Cell><Text size="small">{brand.slug}</Text></Table.Cell>
                <Table.Cell><Badge color={brand.is_active ? "green" : "grey"}>{brand.is_active ? "Active" : "Inactive"}</Badge></Table.Cell>
                <Table.Cell><Text size="small">{brand.sort_order}</Text></Table.Cell>
                <Table.Cell><Button size="small" variant="secondary" onClick={() => startEdit(brand)}>Edit</Button></Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
      {!isLoading && !error && !brands.length && <Text size="small" className="px-6 py-4 text-ui-fg-subtle">No brands match this view.</Text>}

      <FocusModal open={createOpen} onOpenChange={setCreateOpen}>
        <FocusModal.Content>
          <FocusModal.Header><FocusModal.Title>Add motorcycle brand</FocusModal.Title></FocusModal.Header>
          <form onSubmit={(event) => submit(event)} className="flex min-h-0 flex-1 flex-col">
            <FocusModal.Body className="overflow-y-auto p-6"><BrandFields form={form} onChange={setForm} />{formError && <Alert variant="error" className="mt-4">{formError}</Alert>}</FocusModal.Body>
            <FocusModal.Footer><Button size="small" variant="secondary" type="button" onClick={() => setCreateOpen(false)}>Cancel</Button><Button size="small" type="submit" disabled={save.isPending} isLoading={save.isPending}>Create brand</Button></FocusModal.Footer>
          </form>
        </FocusModal.Content>
      </FocusModal>

      <Drawer open={Boolean(editing)} onOpenChange={(open) => { if (!open) setEditing(null) }}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>Edit motorcycle brand</Drawer.Title></Drawer.Header>
          <form onSubmit={(event) => submit(event, editing?.id)} className="flex min-h-0 flex-1 flex-col">
            <Drawer.Body className="overflow-y-auto p-6"><BrandFields form={form} onChange={setForm} />{formError && <Alert variant="error" className="mt-4">{formError}</Alert>}</Drawer.Body>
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

export const config = defineRouteConfig({ label: "Motorcycle brands", icon: Tag, nested: "/products" })
export default MotorcycleBrandsPage
