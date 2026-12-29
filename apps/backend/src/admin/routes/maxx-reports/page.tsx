import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ChartBar } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Badge, Button, Container, Heading, Input, Label, Text } from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import { BADGE_COLORS, DELIVERY_STATUS_LABELS, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, labelFor } from "../../lib/maxx-order-labels"
import { groupStockAlerts, type LowStock, type StockProductAlert } from "../../lib/group-stock-alerts"
import { useCustomRbacAccess } from "../../lib/use-custom-rbac-access"
import { useMaxxExport } from "../../lib/use-maxx-export"

type Report = {
  generated_at: string
  sales: { order_count: number; paid_order_count: number; paid_total_mmk: number }
  sales_trend: { interval: "day" | "month"; points: Array<{ date: string; paid_total_mmk: number; order_count: number }>; previous_paid_total_mmk: number | null }
  top_products: Array<{ product_id: string; title: string; quantity: number; revenue_mmk: number }>
  voucher_usage: Array<{ code: string; orders: number; discount_mmk: number }>
  order_status_counts: Record<string, number>
  payment_status_counts: Record<string, number>
  delivery_status_counts: Record<string, number>
  delivery_performance: { delivered_count: number; failed_count: number; average_dispatch_to_delivery_hours: number | null }
}
type RecentOrder = { id: string; display_id: string; customer_name: string; order_status: string; payment_status: string; delivery_status: string; total_mmk: number; created_at: string | null }
type OrderPage = { orders: RecentOrder[]; count: number }
type ActionGroup = { key: string; title: string; description: string; count: number; orders: RecentOrder[] }

const actionFilters = [
  { key: "payment", title: "Check payments", description: "Oldest transfer checks first", query: "payment_status=verification_pending,payment_rejected" },
  { key: "dispatch", title: "Ready to dispatch", description: "Packed orders awaiting dispatch", query: "order_status=packed" },
  { key: "refund", title: "Resolve refunds", description: "Refund requests awaiting a decision", query: "payment_status=refund_pending" },
]

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })
const money = (amount: number) => `${new Intl.NumberFormat("en-US").format(amount)} MMK`
const isoDay = (date: Date) => date.toISOString().slice(0, 10)
const daysAgo = (days: number) => { const date = new Date(); date.setUTCDate(date.getUTCDate() - days); return isoDay(date) }
const defaultFrom = daysAgo(29)
const formatDate = (value: string | null) => {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

const statusGroups = [
  { label: "Needs attention", keys: ["pending", "awaiting_customer_confirmation", "awaiting_payment"], color: "#e50914" },
  { label: "Preparing", keys: ["confirmed", "preparing", "packed"], color: "#d97706" },
  { label: "In delivery", keys: ["dispatched"], color: "#2563eb" },
  { label: "Completed", keys: ["completed"], color: "#059669" },
  { label: "Closed", keys: ["cancelled", "expired", "returned"], color: "#64748b" },
]

function StatusChart({ counts }: { counts: Record<string, number> }) {
  const groups = statusGroups.map((group) => ({ ...group, count: group.keys.reduce((sum, key) => sum + (counts[key] ?? 0), 0) }))
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const known = groups.reduce((sum, group) => sum + group.count, 0)
  const slices = [...groups, ...(total > known ? [{ label: "Other", count: total - known, color: "#7c3aed" }] : [])]
  const circumference = 2 * Math.PI * 54
  let start = 0
  return <div className="flex flex-col items-center gap-6 sm:flex-row">
    <div className="relative size-44 shrink-0" role="img" aria-label={`Order status distribution, ${total} orders`}>
      <svg viewBox="0 0 144 144" className="size-full" aria-hidden="true">
        <circle cx="72" cy="72" r="54" fill="none" stroke="var(--border-base)" strokeWidth="17" />
        {total > 0 && slices.filter((slice) => slice.count > 0).map((slice) => {
          const length = slice.count / total * circumference
          const offset = start
          start += length
          return <circle key={slice.label} cx="72" cy="72" r="54" fill="none" stroke={slice.color} strokeWidth="17"
            strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`} strokeDashoffset={-offset} transform="rotate(-90 72 72)" />
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center"><Text size="small" className="text-ui-fg-subtle">Orders</Text><Heading level="h3" className="text-2xl tabular-nums">{total}</Heading></div>
    </div>
    <div className="grid w-full gap-2" aria-label="Order status counts">
      {slices.map((slice) => <div key={slice.label} className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} aria-hidden="true" /><Text size="small" className="truncate text-ui-fg-subtle">{slice.label}</Text></div>
        <Text size="small" weight="plus" className="tabular-nums">{slice.count} <span className="text-ui-fg-muted">({total ? Math.round(slice.count / total * 100) : 0}%)</span></Text>
      </div>)}
    </div>
  </div>
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <Container className="flex min-h-28 flex-col justify-between gap-3 p-5"><Text size="small" className="text-ui-fg-subtle">{label}</Text>
    <div><Heading level="h2" className="text-2xl tabular-nums">{value}</Heading><Text size="small" className="mt-1 text-ui-fg-muted">{detail}</Text></div></Container>
}

function SalesTrend({ trend }: { trend: Report["sales_trend"] }) {
  const maximum = Math.max(0, ...trend.points.map((point) => point.paid_total_mmk))
  const total = trend.points.reduce((sum, point) => sum + point.paid_total_mmk, 0)
  const change = trend.previous_paid_total_mmk && trend.previous_paid_total_mmk > 0
    ? Math.round((total - trend.previous_paid_total_mmk) / trend.previous_paid_total_mmk * 100)
    : null
  const formatTick = (date: string) => new Date(`${date.length === 7 ? `${date}-01` : date}T00:00:00Z`)
    .toLocaleDateString("en-GB", { month: "short", ...(trend.interval === "day" ? { day: "numeric" as const } : {}) })
  return <Container className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><Heading level="h2">Sales trend</Heading><Text size="small" className="text-ui-fg-muted">Paid revenue by {trend.interval}{trend.interval === "month" ? " · up to 12 months in the selected period" : " in the selected period"}</Text></div><div className="text-right"><Text size="small" weight="plus" className="block">{money(total)} shown</Text>{trend.previous_paid_total_mmk !== null && <Text size="small" className="block text-ui-fg-muted">Previous same-length period: {money(trend.previous_paid_total_mmk)}{change !== null ? ` · ${change > 0 ? "+" : ""}${change}%` : ""}</Text>}</div></div>
    {maximum === 0 ? <Text size="small" className="block py-8 text-ui-fg-muted">No paid sales in the displayed dates.</Text> : <div className="mt-6" role="img" aria-label={`Paid revenue trend, ${trend.points.length} ${trend.interval === "day" ? "daily" : "monthly"} periods, ${money(total)} shown`}>
      <div className="flex h-40 items-end gap-1 border-b border-ui-border-base" aria-hidden="true">{trend.points.map((point) => <div key={point.date} className="group relative flex h-full min-w-0 flex-1 items-end" title={`${point.date}: ${money(point.paid_total_mmk)}, ${point.order_count} orders`}><div className="w-full rounded-t bg-[#e50914] transition-opacity group-hover:opacity-75" style={{ height: `${point.paid_total_mmk ? Math.max(4, point.paid_total_mmk / maximum * 100) : 0}%` }} /></div>)}</div>
      <div className="mt-2 flex justify-between text-xs text-ui-fg-muted"><span>{formatTick(trend.points[0].date)}</span><span>{formatTick(trend.points[trend.points.length - 1].date)}</span></div>
    </div>}
    <ul className="sr-only">{trend.points.map((point) => <li key={point.date}>{point.date}: {money(point.paid_total_mmk)}, {point.order_count} orders</li>)}</ul>
  </Container>
}

function StockPhoto({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false)
  return <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-ui-border-base bg-ui-bg-subtle">
    {src && !failed
      ? <img src={src} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailed(true)} />
      : <span className="text-[10px] text-ui-fg-muted">No photo</span>}
  </div>
}

function StockProductRow({ product, canOpen }: { product: StockProductAlert; canOpen: boolean }) {
  return <div className="px-5 py-3">
    <div className="flex items-center gap-3"><StockPhoto key={product.image_url} src={product.image_url} /><Text size="small" weight="plus" className="min-w-0 truncate">{product.name}</Text></div>
    <div className="ml-14 mt-2 divide-y divide-ui-border-base">{product.variants.map((alert) => {
      const content = <><Text size="small" weight="plus" className="shrink-0">{alert.item.variant_name || "Standard"}</Text><div className="flex flex-wrap gap-1.5">
        {alert.total_quantity !== null && <Badge size="xsmall" color={alert.total_quantity <= 0 ? "red" : "orange"}>{alert.total_quantity} total</Badge>}
        {alert.locations.map((location) => <Badge key={location.id} size="xsmall" color={location.available_quantity <= 0 ? "red" : "orange"}>{location.name}: {location.available_quantity} available</Badge>)}
      </div></>
      return canOpen
        ? <Link key={alert.item.id} to={`/inventory/${alert.item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 hover:bg-ui-bg-subtle focus-visible:shadow-borders-focus">{content}</Link>
        : <div key={alert.item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">{content}</div>
    })}</div>
  </div>
}

export const config = defineRouteConfig({ label: "Home", icon: ChartBar, rank: -1 })

const MaxxReportsPage = () => {
  const exportFile = useMaxxExport()
  const canExport = useCustomRbacAccess("reports:write")
  const canReadOrders = useCustomRbacAccess("orders:read")
  const canReadInventory = useCustomRbacAccess("inventory-items:read")
  const [fromInput, setFromInput] = useState(defaultFrom)
  const [toInput, setToInput] = useState("")
  const [range, setRange] = useState({ from: defaultFrom, to: "" })
  const [period, setPeriod] = useState("30")
  const invalidRange = Boolean(fromInput && toInput && fromInput > toInput)
  const params = new URLSearchParams()
  if (range.from) params.set("from", range.from)
  if (range.to) params.set("to", range.to)
  const query = params.toString()
  const orderParams = new URLSearchParams({ limit: "5", offset: "0" })
  if (range.from) orderParams.set("from", range.from)
  if (range.to) orderParams.set("to", range.to)
  const report = useQuery({ queryKey: ["maxx-reports", range.from, range.to], queryFn: () => sdk.client.fetch<Report>(`/admin/maxx/reports${query ? `?${query}` : ""}`), placeholderData: keepPreviousData, staleTime: 30_000 })
  const stock = useQuery({ queryKey: ["maxx-home-low-stock"], queryFn: () => sdk.client.fetch<LowStock>("/admin/maxx/reports/low-stock?threshold=5&limit=5&offset=0"), staleTime: 15_000 })
  const recent = useQuery({ queryKey: ["maxx-home-recent-orders", range.from, range.to], queryFn: () => sdk.client.fetch<OrderPage>(`/admin/maxx/orders?${orderParams}`), enabled: canReadOrders, staleTime: 10_000 })
  const actions = useQuery({
    queryKey: ["maxx-home-actions"],
    queryFn: async (): Promise<ActionGroup[]> => Promise.all(actionFilters.map(async (group) => {
      const page = await sdk.client.fetch<OrderPage>(`/admin/maxx/orders?limit=3&sort=oldest&${group.query}`)
      return { key: group.key, title: group.title, description: group.description, count: page.count, orders: page.orders }
    })),
    enabled: canReadOrders,
    staleTime: 10_000,
  })

  function selectPeriod(value: "all" | "7" | "30") {
    setPeriod(value)
    const from = value === "all" ? "" : daysAgo(Number(value) - 1)
    setFromInput(from)
    setToInput("")
    setRange({ from, to: "" })
  }

  const data = report.data
  const updatingPeriod = report.isPlaceholderData && report.isFetching
  const stockProducts = stock.data ? groupStockAlerts(stock.data) : []
  const periodLabel = period === "all" ? "All time" : period === "custom" ? "Custom dates" : `Last ${period} days`

  return <div className="mx-auto flex max-w-screen-2xl flex-col gap-5 pb-8">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><Heading level="h1">Home</Heading><Text size="small" className="mt-1 text-ui-fg-subtle">Start with orders that need work, then review sales and stock.</Text></div>
      <div className="flex items-center gap-2"><Text size="small" className="min-w-40 text-right text-ui-fg-muted" role="status" aria-live="polite">{updatingPeriod ? "Updating selected period…" : data ? `Updated ${formatDate(data.generated_at)}` : ""}</Text>
        <Button size="small" variant="secondary" isLoading={report.isFetching || stock.isFetching || recent.isFetching || actions.isFetching} onClick={() => { void report.refetch(); void stock.refetch(); if (canReadOrders) { void recent.refetch(); void actions.refetch() } }}>Refresh</Button></div></div>
    <Container className="p-5"><Text weight="plus">Your daily workflow</Text><div className="mt-3 grid gap-3 md:grid-cols-3">
      <Text size="small" className="text-ui-fg-subtle"><strong className="text-ui-fg-base">1. Check orders</strong><br />Open a waiting order below when you have order access.</Text>
      <Text size="small" className="text-ui-fg-subtle"><strong className="text-ui-fg-base">2. Review results</strong><br />Choose a reporting period to compare sales and order progress.</Text>
      <Text size="small" className="text-ui-fg-subtle"><strong className="text-ui-fg-base">3. Watch stock</strong><br />Check low-stock items before they run out.</Text>
    </div></Container>
    <Container className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><Text weight="plus">Reporting period: {periodLabel}</Text><Text size="small" className="text-ui-fg-muted">Changes sales, charts and latest orders. The work queue and stock always show what needs attention now.</Text></div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick reporting periods">{(["7", "30", "all"] as const).map((value) => <Button key={value} size="small" variant="transparent" data-maxx-period aria-pressed={period === value} onClick={() => selectPeriod(value)}>{value === "all" ? "All time" : `Last ${value} days`}</Button>)}</div></div>
      <div className="flex flex-wrap items-end gap-2"><div className="flex flex-col gap-1"><Label htmlFor="home-from">From</Label><Input id="home-from" type="date" value={fromInput} max={toInput || undefined} onChange={(event) => setFromInput(event.target.value)} /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="home-to">To</Label><Input id="home-to" type="date" value={toInput} min={fromInput || undefined} onChange={(event) => setToInput(event.target.value)} /></div>
        <Button size="small" disabled={invalidRange || (!fromInput && !toInput)} onClick={() => { setPeriod("custom"); setRange({ from: fromInput, to: toInput }) }}>Apply dates</Button>
        <Button size="small" variant="transparent" onClick={() => selectPeriod("all")}>All dates</Button></div>
      {invalidRange && <Text size="small" className="text-ui-fg-error" role="alert">The end date must be on or after the start date.</Text>}
    </Container>
    {canReadOrders && <section aria-label="Orders needing action"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><Heading level="h2">Needs action now</Heading><Text size="small" className="text-ui-fg-muted">Live work queue. Date filters above do not change these orders.</Text></div><Button size="small" variant="transparent" asChild><Link to="/maxx-orders">All orders</Link></Button></div>
      {actions.error && <Alert variant="error">Could not load the work queue. <Button size="small" variant="transparent" onClick={() => void actions.refetch()}>Try again</Button></Alert>}
      {actions.isLoading && <Container className="p-5"><Text size="small">Loading work queue…</Text></Container>}
      {actions.data && <div className="grid gap-3 lg:grid-cols-3">{actions.data.map((group) => <Container key={group.key} className="p-0"><div className="flex items-start justify-between gap-3 border-b border-ui-border-base px-4 py-3"><div><Text weight="plus">{group.title}</Text><Text size="small" className="block text-ui-fg-muted">{group.description}</Text></div><Badge color={group.count ? "orange" : "green"} size="small">{group.count}</Badge></div>
        {group.orders.length ? <div className="divide-y divide-ui-border-base">{group.orders.map((order) => <Link key={order.id} to={`/maxx-orders/${order.id}`} className="flex min-h-11 items-center justify-between gap-2 px-4 py-3 hover:bg-ui-bg-subtle focus-visible:shadow-borders-focus"><div className="min-w-0"><Text size="small" weight="plus" className="block truncate">{order.display_id}</Text><Text size="small" className="block truncate text-ui-fg-muted">{order.customer_name || "Customer"} · {formatDate(order.created_at)}</Text></div><Text size="small" className="shrink-0 text-ui-fg-muted">Open order</Text></Link>)}</div> : <Text size="small" className="block px-4 py-5 text-ui-fg-muted">No orders waiting</Text>}
        {group.count > group.orders.length && <Text size="small" className="block border-t border-ui-border-base px-4 py-2 text-ui-fg-muted">+{group.count - group.orders.length} more in Orders</Text>}</Container>)}</div>}
    </section>}
    {report.error && <Alert variant="error">Could not load the report. <Button size="small" variant="transparent" onClick={() => void report.refetch()}>Try again</Button></Alert>}
    {report.isLoading && <Container className="p-6"><Text>Loading dashboard…</Text></Container>}
    {data && <div className={`flex flex-col gap-5 transition-opacity duration-200 motion-reduce:transition-none ${updatingPeriod ? "opacity-60" : "opacity-100"}`} aria-busy={updatingPeriod}>
      <div><Heading level="h2">Reporting overview</Heading><Text size="small" className="text-ui-fg-muted">Showing {periodLabel.toLowerCase()}. Paid sales count only completed payments.</Text></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Paid sales" value={money(data.sales.paid_total_mmk)} detail={`${data.sales.paid_order_count} paid orders in ${periodLabel.toLowerCase()}`} />
        <Metric label="Orders received" value={String(data.sales.order_count)} detail="Orders placed in this period" />
        <Metric label="Delivered orders" value={String(data.delivery_performance.delivered_count)} detail={`${data.delivery_performance.failed_count} failed deliveries in this period`} />
        <Metric label="Low-stock items" value={stock.data ? String(stock.data.count) : stock.isLoading ? "Loading…" : "Unavailable"} detail="Current stock across all locations" />
      </div>
      <SalesTrend trend={data.sales_trend} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,420px)]">
        <Container className="p-0"><div className="flex items-center justify-between border-b border-ui-border-base px-5 py-4"><div><Heading level="h2">Latest orders</Heading><Text size="small" className="text-ui-fg-muted">Five most recent orders in selected period</Text></div>{canReadOrders && <Button size="small" variant="transparent" asChild><Link to="/maxx-orders">All orders</Link></Button>}</div>
          {!canReadOrders && <Text size="small" className="block p-5 text-ui-fg-muted">Order access is required to view recent orders.</Text>}
          {canReadOrders && recent.isLoading && <Text size="small" className="block p-5">Loading orders…</Text>}
          {recent.error && <Text size="small" className="block p-5 text-ui-fg-error">Could not load recent orders.</Text>}
          {recent.data?.orders.length === 0 && <Text size="small" className="block p-5 text-ui-fg-muted">No orders in the selected period.</Text>}
          <div className="min-h-40 divide-y divide-ui-border-base">{recent.data?.orders.map((order) => <Link key={order.id} to={`/maxx-orders/${order.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 outline-none hover:bg-ui-bg-subtle focus-visible:shadow-borders-focus">
            <div className="min-w-40"><Text size="small" weight="plus">{order.display_id}</Text><Text size="small" className="truncate text-ui-fg-muted">{order.customer_name || "Customer"} · {formatDate(order.created_at)}</Text></div>
            <div className="flex flex-wrap items-center gap-2"><Badge size="xsmall" color={BADGE_COLORS[order.order_status] ?? "grey"}>{labelFor(ORDER_STATUS_LABELS, order.order_status)}</Badge>
              <Badge size="xsmall" color={BADGE_COLORS[order.payment_status] ?? "grey"}>{labelFor(PAYMENT_STATUS_LABELS, order.payment_status)}</Badge>
              <Badge size="xsmall" color={BADGE_COLORS[order.delivery_status] ?? "grey"}>{labelFor(DELIVERY_STATUS_LABELS, order.delivery_status)}</Badge>
              <Text size="small" weight="plus" className="min-w-24 text-right tabular-nums">{money(Number(order.total_mmk))}</Text></div>
          </Link>)}</div>
        </Container>
        <Container className="p-5"><Heading level="h2">Order mix</Heading><Text size="small" className="mb-5 text-ui-fg-muted">Status in selected period</Text><StatusChart counts={data.order_status_counts} /></Container>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Container className="p-0"><div className="border-b border-ui-border-base px-5 py-4"><Heading level="h2">Best sellers</Heading><Text size="small" className="text-ui-fg-muted">Paid orders in selected period</Text></div>
          {data.top_products.length === 0 ? <Text size="small" className="block p-5 text-ui-fg-muted">No paid product sales in this period.</Text> : <div className="divide-y divide-ui-border-base">{data.top_products.slice(0, 5).map((item, index) => <div key={item.product_id} className="flex items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0"><Text size="small" weight="plus" className="truncate">{index + 1}. {item.title || item.product_id}</Text><Text size="small" className="text-ui-fg-muted">{item.quantity} sold</Text></div><Text size="small" weight="plus" className="shrink-0 tabular-nums">{money(item.revenue_mmk)}</Text></div>)}</div>}
        </Container>
        <Container className="p-0"><div className="border-b border-ui-border-base px-5 py-4"><Heading level="h2">Low stock watch</Heading><Text size="small" className="text-ui-fg-muted">5 or fewer available · grouped by product</Text></div>
          {stock.error && <Text size="small" className="block p-5 text-ui-fg-error">Could not load stock levels.</Text>}
          {stock.isLoading && <Text size="small" className="block p-5">Loading stock…</Text>}
          {stock.data && <><Text size="small" className="block border-b border-ui-border-base px-5 py-2 text-ui-fg-muted">{stock.data.count} low stock items across all locations · {stock.data.location_count} location alerts</Text>
            {stockProducts.length === 0 && <Text size="small" className="block p-5 text-ui-fg-muted">No low stock alerts.</Text>}
            <div className="divide-y divide-ui-border-base">{stockProducts.map((product) => <StockProductRow key={product.key} product={product} canOpen={canReadInventory} />)}</div>
            {(stock.data.count > stock.data.items.length || stock.data.location_count > stock.data.location_items.length) && <Text size="small" className="block border-t border-ui-border-base px-5 py-3 text-ui-fg-muted">Showing the first {stock.data.items.length} low stock items and {stock.data.location_items.length} location alerts.</Text>}</>}
        </Container>
      </div>
      <Container className="p-0"><div className="border-b border-ui-border-base px-5 py-4"><Heading level="h2">Voucher performance</Heading><Text size="small" className="text-ui-fg-muted">Most used codes in paid orders</Text></div>
        {data.voucher_usage.length === 0 ? <Text size="small" className="block p-5 text-ui-fg-muted">No voucher use in this period.</Text> : <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">{data.voucher_usage.slice(0, 6).map((item) => <div key={item.code} className="rounded-lg bg-ui-bg-subtle p-4"><Text size="small" weight="plus">{item.code}</Text><Text size="small" className="mt-1 block text-ui-fg-muted">{item.orders} orders · {money(item.discount_mmk)} discount</Text></div>)}</div>}
      </Container>
    </div>}
    {canExport && <Container className="flex flex-wrap items-center justify-between gap-3 p-5"><div><Heading level="h2">Export reports</Heading><Text size="small" className="text-ui-fg-muted">Summary includes totals and rankings. Orders includes individual records. Files appear in Notifications when ready.</Text></div>
      <div className="flex flex-wrap gap-2"><Button size="small" variant="secondary" disabled={!data || exportFile.isPending} onClick={() => exportFile.mutate({ kind: "summary", format: "csv", query })}>Summary CSV</Button>
        <Button size="small" variant="secondary" disabled={!data || exportFile.isPending} onClick={() => exportFile.mutate({ kind: "summary", format: "xlsx", query })}>Summary Excel</Button>
        <Button size="small" variant="secondary" disabled={!data || exportFile.isPending} onClick={() => exportFile.mutate({ kind: "orders", format: "csv", query })}>Orders CSV</Button>
        <Button size="small" variant="secondary" disabled={!data || exportFile.isPending} onClick={() => exportFile.mutate({ kind: "orders", format: "xlsx", query })}>Orders Excel</Button></div>
    </Container>}
  </div>
}

export default MaxxReportsPage
