import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Drawer, Heading, Input, Label, Select, Switch, Table, Text } from "@medusajs/ui"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { useCustomRbacAccess } from "../lib/use-custom-rbac-access"

type Kind = "voucher" | "tier" | "attribute" | "transport"
type RecordValue = string | number | boolean | null
type Item = { id: string; [key: string]: RecordValue }
type Redemption = { order_id: string; order_number: string; customer_name: string; order_created_at: string; discount_mmk: number }
type RedemptionPage = { code: string; count: number; redemptions: Redemption[] }
type Field = { key: string; label: string; type?: "number" | "boolean" | "select" | "date"; options?: string[]; optional?: boolean }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

const config: Record<Kind, { title: string; path: string; resource: string; summary: string; fields: Field[] }> = {
  voucher: {
    title: "Vouchers", path: "/admin/maxx/vouchers", resource: "vouchers",
    summary: "Create discount codes and control their validity. Existing orders retain their original discount.",
    fields: [
      { key: "code", label: "Code" },
      { key: "discount_type", label: "Discount type", type: "select", options: ["fixed", "percentage"] },
      { key: "discount_value", label: "Discount value", type: "number" },
      { key: "minimum_order_mmk", label: "Minimum order MMK", type: "number", optional: true },
      { key: "total_usage_limit", label: "Total usage limit", type: "number", optional: true },
      { key: "per_customer_usage_limit", label: "Per customer limit", type: "number", optional: true },
      { key: "starts_at", label: "Start date", type: "date", optional: true },
      { key: "ends_at", label: "End date", type: "date", optional: true },
      { key: "is_active", label: "Active", type: "boolean" },
    ],
  },
  tier: {
    title: "Quantity price tiers", path: "/admin/maxx/quantity-price-tiers", resource: "quantity-price-tiers",
    summary: "Manage per variant MMK tiers. Checkout uses these only when MAXX_APPLY_TIER_PRICING is enabled.",
    fields: [
      { key: "variant_id", label: "Variant ID" },
      { key: "min_qty", label: "Minimum quantity", type: "number" },
      { key: "max_qty", label: "Maximum quantity", type: "number", optional: true },
      { key: "tier_price_mmk", label: "Unit price MMK", type: "number" },
      { key: "is_active", label: "Active", type: "boolean" },
    ],
  },
  attribute: {
    title: "Product attributes", path: "/admin/maxx/product-attributes", resource: "product-attributes",
    summary: "Define fields available to product attribute values.",
    fields: [
      { key: "key", label: "Key" },
      { key: "label_my", label: "Myanmar label" },
      { key: "label_en", label: "English label", optional: true },
      { key: "field_type", label: "Field type", type: "select", options: ["text", "number", "boolean"] },
      { key: "sort_order", label: "Sort order", type: "number" },
      { key: "is_required", label: "Required", type: "boolean" },
      { key: "is_visible", label: "Visible", type: "boolean" },
    ],
  },
  transport: {
    title: "Transport gates", path: "/admin/maxx/transport-gates", resource: "transport-gates",
    summary: "Manage bus companies and collection gates. Delivery fees remain confirmed by staff.",
    fields: [
      { key: "code", label: "Code" },
      { key: "company_name", label: "Company name" },
      { key: "gate_name", label: "Gate name" },
      { key: "region", label: "Region" },
      { key: "township", label: "Township", optional: true },
      { key: "contact_phone", label: "Contact phone", optional: true },
      { key: "is_active", label: "Active", type: "boolean" },
    ],
  },
}

function initialForm(kind: Kind, item?: Item): Record<string, string | boolean> {
  return Object.fromEntries(config[kind].fields.map((field) => [field.key,
    field.type === "boolean" ? (item?.[field.key] ?? (field.key === "is_active" || field.key === "is_visible")) === true
      : field.type === "date" ? String(item?.[field.key] ?? "").slice(0, 10)
      : String(item?.[field.key] ?? (field.key === "minimum_order_mmk" || field.key === "sort_order" ? 0 : field.type === "select" ? field.options?.[0] ?? "" : "")),
  ]))
}

function toPayload(kind: Kind, form: Record<string, string | boolean>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const field of config[kind].fields) {
    const value = form[field.key]
    if (field.type === "boolean") result[field.key] = value === true
    else if (field.type === "number") {
      if (value === "" && field.optional) result[field.key] = null
      else {
        const number = Number(value)
        if (!Number.isFinite(number) || value === "") throw new Error(`${field.label} must be a number`)
        result[field.key] = number
      }
    } else if (value === "" && field.optional) result[field.key] = null
    else if (field.type === "date") {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
        throw new Error(`${field.label} must be a valid date`)
      }
      result[field.key] = field.key === "ends_at" ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
    }
    else if (typeof value === "string" && value.trim()) result[field.key] = value.trim()
    else throw new Error(`${field.label} is required`)
  }
  if (kind === "voucher" && result.starts_at && result.ends_at && String(result.starts_at) > String(result.ends_at)) {
    throw new Error("End date must be on or after start date")
  }
  return result
}

export function MaxxMerchandisingPage({ kind }: { kind: Kind }) {
  const settings = config[kind]
  const canRead = useCustomRbacAccess(`${settings.resource}:read`)
  const canWrite = useCustomRbacAccess(`${settings.resource}:write`)
  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [editing, setEditing] = useState<Item | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<Record<string, string | boolean>>(() => initialForm(kind))
  const [formError, setFormError] = useState("")
  const [historyVoucher, setHistoryVoucher] = useState<{ id: string; code: string } | null>(null)
  const [historyOffset, setHistoryOffset] = useState(0)
  const { data, isLoading, isFetching, isPlaceholderData, error } = useQuery({
    queryKey: ["maxx-merchandising", kind, offset],
    queryFn: () => sdk.client.fetch<{ items: Item[]; count: number }>(`${settings.path}?limit=30&offset=${offset}`),
    enabled: canRead,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })
  const history = useQuery({
    queryKey: ["maxx-voucher-redemptions", historyVoucher?.id, historyOffset],
    queryFn: () => sdk.client.fetch<RedemptionPage>(
      `/admin/maxx/vouchers/${encodeURIComponent(historyVoucher!.id)}/redemptions?limit=20&offset=${historyOffset}`
    ),
    enabled: kind === "voucher" && canRead && Boolean(historyVoucher),
    staleTime: 10_000,
  })
  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => sdk.client.fetch(
      editing ? `${settings.path}/${encodeURIComponent(editing.id)}` : settings.path,
      { method: editing ? "PATCH" : "POST", body: payload }
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-merchandising", kind] })
      setOpen(false)
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Unable to save"),
  })

  function showForm(item?: Item) {
    setEditing(item ?? null)
    setForm(initialForm(kind, item))
    setFormError("")
    setOpen(true)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    try { save.mutate(toPayload(kind, form)) }
    catch (cause) { setFormError(cause instanceof Error ? cause.message : "Invalid values") }
  }

  const labelKey = kind === "voucher" || kind === "transport" ? "code" : kind === "tier" ? "variant_id" : "label_my"
  return (
    <Container className="p-0">
      <div className="flex items-center justify-between gap-4 border-b border-ui-border-base px-6 py-4">
        <div><Heading>{settings.title}</Heading><Text size="small" className="text-ui-fg-subtle">{settings.summary}</Text></div>
        {canWrite && <Button size="small" onClick={() => showForm()}>Create</Button>}
      </div>
      {error && <Alert variant="error" className="m-6">Could not load {settings.title.toLowerCase()}.</Alert>}
      {isLoading && <Text className="p-6">Loading...</Text>}
      {isPlaceholderData && isFetching && <Text size="small" role="status" className="px-6 pt-3 text-ui-fg-muted">Updating {settings.title.toLowerCase()}…</Text>}
      {data && <div aria-busy={isPlaceholderData && isFetching} className={`transition-opacity duration-200 motion-reduce:transition-none ${isPlaceholderData && isFetching ? "opacity-60" : "opacity-100"}`}>
        <Table>
          <Table.Header><Table.Row><Table.HeaderCell>Name</Table.HeaderCell><Table.HeaderCell>Details</Table.HeaderCell><Table.HeaderCell>State</Table.HeaderCell><Table.HeaderCell>Actions</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>{data.items.map((item) => <Table.Row key={item.id}>
            <Table.Cell>{String(item[labelKey] ?? "")}</Table.Cell>
            <Table.Cell>{kind === "voucher" ? `${item.discount_value} ${item.discount_type}` : kind === "tier" ? `Qty ${item.min_qty} · ${item.tier_price_mmk} MMK` : kind === "transport" ? `${item.company_name} · ${item.gate_name}` : String(item.key)}</Table.Cell>
            <Table.Cell>{item.is_active === false || item.is_visible === false ? "Inactive" : "Active"}</Table.Cell>
            <Table.Cell><div className="flex flex-wrap gap-2">
              {kind === "voucher" && <Button size="small" variant="secondary" onClick={() => { setHistoryOffset(0); setHistoryVoucher({ id: item.id, code: String(item.code) }) }}>History</Button>}
              {canWrite && <Button size="small" variant="secondary" onClick={() => showForm(item)}>Edit</Button>}
            </div></Table.Cell>
          </Table.Row>)}</Table.Body>
        </Table>
        <div className="flex items-center justify-between px-6 py-4"><Text size="small">{data.count} total</Text>
          <div className="flex gap-2"><Button size="small" variant="secondary" disabled={offset === 0 || isFetching} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</Button>
            <Button size="small" variant="secondary" disabled={offset + 30 >= data.count || isFetching} onClick={() => setOffset(offset + 30)}>Next</Button></div>
        </div>
      </div>}
      <Drawer open={open} onOpenChange={setOpen}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>{editing ? `Edit ${settings.title}` : `Create ${settings.title}`}</Drawer.Title></Drawer.Header>
          <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
            <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
              {settings.fields.map((field) => <div key={field.key} className="flex flex-col gap-1.5">
                <Label htmlFor={`${kind}-${field.key}`}>{field.label}</Label>
                {field.type === "boolean" ? <Switch id={`${kind}-${field.key}`} checked={form[field.key] === true} onCheckedChange={(checked) => setForm({ ...form, [field.key]: checked })} />
                  : field.type === "select" ? <Select value={String(form[field.key] ?? "")} onValueChange={(value) => setForm({ ...form, [field.key]: value })}>
                    <Select.Trigger><Select.Value /></Select.Trigger><Select.Content>{field.options?.map((option) => <Select.Item key={option} value={option}>{option}</Select.Item>)}</Select.Content>
                  </Select> : <Input id={`${kind}-${field.key}`} type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} value={String(form[field.key] ?? "")}
                    required={!field.optional} onChange={(event) => setForm({ ...form, [field.key]: event.target.value })} />}
              </div>)}
              {formError && <Alert variant="error">{formError}</Alert>}
            </Drawer.Body>
            <Drawer.Footer><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" isLoading={save.isPending}>Save</Button></Drawer.Footer>
          </form>
        </Drawer.Content>
      </Drawer>
      {kind === "voucher" && <Drawer open={Boolean(historyVoucher)} onOpenChange={(isOpen) => { if (!isOpen) setHistoryVoucher(null) }}>
        <Drawer.Content>
          <Drawer.Header><Drawer.Title>{historyVoucher?.code} redemption history</Drawer.Title></Drawer.Header>
          <Drawer.Body className="overflow-y-auto">
            <Text size="small" className="text-ui-fg-subtle">Paid orders using this voucher. The date shown is the order date.</Text>
            {history.isLoading && <Text className="py-4">Loading history...</Text>}
            {history.error && <Alert variant="error" className="my-4">Could not load redemption history.</Alert>}
            {history.data && <div className="mt-4 flex flex-col gap-4">
              <Text size="small">{history.data.count} paid redemption{history.data.count === 1 ? "" : "s"}</Text>
              {history.data.redemptions.length === 0 ? <Text size="small" className="text-ui-fg-subtle">No paid redemptions yet.</Text> :
                <Table><Table.Header><Table.Row><Table.HeaderCell>Order</Table.HeaderCell><Table.HeaderCell>Customer</Table.HeaderCell><Table.HeaderCell>Order date</Table.HeaderCell><Table.HeaderCell>Discount MMK</Table.HeaderCell></Table.Row></Table.Header>
                  <Table.Body>{history.data.redemptions.map((entry) => <Table.Row key={entry.order_id}>
                    <Table.Cell><Link className="text-ui-fg-interactive" to={`/maxx-orders/${entry.order_id}`}>{entry.order_number}</Link></Table.Cell>
                    <Table.Cell>{entry.customer_name}</Table.Cell>
                    <Table.Cell>{new Date(entry.order_created_at).toLocaleDateString()}</Table.Cell>
                    <Table.Cell>{entry.discount_mmk.toLocaleString()}</Table.Cell>
                  </Table.Row>)}</Table.Body></Table>}
              <div className="flex items-center justify-between"><Text size="small">{history.data.count ? historyOffset + 1 : 0}–{Math.min(historyOffset + 20, history.data.count)} of {history.data.count}</Text>
                <div className="flex gap-2"><Button size="small" variant="secondary" disabled={historyOffset === 0 || history.isFetching} onClick={() => setHistoryOffset(Math.max(0, historyOffset - 20))}>Previous</Button>
                  <Button size="small" variant="secondary" disabled={historyOffset + 20 >= history.data.count || history.isFetching} onClick={() => setHistoryOffset(historyOffset + 20)}>Next</Button></div>
              </div>
            </div>}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer>}
    </Container>
  )
}
