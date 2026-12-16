import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ChartBar } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Heading, Input, Label, Table, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"

type Report = {
  sales: { order_count: number; paid_order_count: number; paid_total_mmk: number }
  top_products: Array<{ product_id: string; title: string; quantity: number; revenue_mmk: number }>
  voucher_usage: Array<{ code: string; orders: number; discount_mmk: number }>
  delivery_performance: { delivered_count: number; failed_count: number; average_dispatch_to_delivery_hours: number | null }
}
type LowStock = { items: Array<{ id: string; sku: string | null; available_quantity: number }>; count: number }
const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

function downloadSummaryCsv(report: Report, from: string, to: string) {
  const rows: Array<Array<string | number>> = [
    ["Report", "From", "To", "Value"],
    ["Orders", from, to, report.sales.order_count],
    ["Paid orders", from, to, report.sales.paid_order_count],
    ["Paid total MMK", from, to, report.sales.paid_total_mmk],
    ["Delivered", from, to, report.delivery_performance.delivered_count],
    ["Failed delivery", from, to, report.delivery_performance.failed_count],
    ["Average dispatch to delivery hours", from, to, report.delivery_performance.average_dispatch_to_delivery_hours ?? ""],
    [],
    ["Best sellers", "Quantity", "Revenue MMK"],
    ...report.top_products.map((item) => [item.title || item.product_id, item.quantity, item.revenue_mmk]),
    [],
    ["Voucher usage", "Paid orders", "Discount MMK"],
    ...report.voucher_usage.map((item) => [item.code, item.orders, item.discount_mmk]),
  ]
  const csv = rows.map((row) => row.map((value) => {
    const raw = String(value)
    const safe = /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw
    return `"${safe.replace(/"/g, '""')}"`
  }).join(",")).join("\r\n")
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = `reports-${from || "all"}-${to || "all"}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const config = defineRouteConfig({ label: "Reports", icon: ChartBar })

const MaxxReportsPage = () => {
  const [threshold, setThreshold] = useState(5)
  const [offset, setOffset] = useState(0)
  const [fromInput, setFromInput] = useState("")
  const [toInput, setToInput] = useState("")
  const [range, setRange] = useState({ from: "", to: "" })
  const invalidRange = Boolean(fromInput && toInput && fromInput > toInput)
  const rangeQuery = new URLSearchParams()
  if (range.from) rangeQuery.set("from", range.from)
  if (range.to) rangeQuery.set("to", range.to)
  const query = rangeQuery.toString()
  const excelQuery = new URLSearchParams(rangeQuery)
  excelQuery.set("format", "xlsx")
  const report = useQuery({
    queryKey: ["maxx-reports", range.from, range.to],
    queryFn: () => sdk.client.fetch<Report>(`/admin/maxx/reports${query ? `?${query}` : ""}`),
  })
  const stock = useQuery({ queryKey: ["maxx-low-stock", threshold, offset], queryFn: () => sdk.client.fetch<LowStock>(
    `/admin/maxx/reports/low-stock?threshold=${threshold}&limit=30&offset=${offset}`
  ) })
  return <div className="flex flex-col gap-4">
    <Container className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><Heading>Reports</Heading><Text size="small" className="text-ui-fg-subtle">Paid sales, product demand, voucher use and delivery results.</Text></div>
        <Button size="small" variant="secondary" isLoading={report.isFetching || stock.isFetching} onClick={() => { void report.refetch(); void stock.refetch() }}>Refresh</Button></div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1"><Label htmlFor="report-from">From</Label><Input id="report-from" type="date" value={fromInput} max={toInput || undefined} onChange={(event) => setFromInput(event.target.value)} /></div>
        <div className="flex flex-col gap-1"><Label htmlFor="report-to">To</Label><Input id="report-to" type="date" value={toInput} min={fromInput || undefined} onChange={(event) => setToInput(event.target.value)} /></div>
        <Button size="small" disabled={invalidRange} onClick={() => setRange({ from: fromInput, to: toInput })}>Apply dates</Button>
        <Button size="small" variant="secondary" onClick={() => { setFromInput(""); setToInput(""); setRange({ from: "", to: "" }) }}>Clear</Button>
      </div>
      {invalidRange && <Text size="small" className="text-ui-fg-error" role="alert">The end date must be on or after the start date.</Text>}
      <div className="flex flex-wrap gap-2">
        <Button size="small" variant="secondary" disabled={!report.data || report.isFetching} onClick={() => report.data && downloadSummaryCsv(report.data, range.from, range.to)}>Export summary CSV</Button>
        <Button size="small" variant="secondary" disabled={!report.data || report.isFetching} asChild><a href={`/admin/maxx/reports?${excelQuery}`}>Export summary Excel</a></Button>
        <Button size="small" variant="secondary" asChild><a href={`/admin/maxx/reports/orders-csv${query ? `?${query}` : ""}`}>Export orders CSV</a></Button>
        <Button size="small" variant="secondary" asChild><a href={`/admin/maxx/reports/orders-xlsx${query ? `?${query}` : ""}`}>Export orders Excel</a></Button>
      </div>
    </Container>
    {(report.error || stock.error) && <Alert variant="error">Could not load all report data.</Alert>}
    {report.isLoading && <Text className="px-6">Loading report...</Text>}
    {report.data && <>
      <div className="grid gap-4 md:grid-cols-3">
        <Container className="p-6"><Text size="small">Orders</Text><Heading>{report.data.sales.order_count}</Heading><Text size="small">{report.data.sales.paid_order_count} paid</Text></Container>
        <Container className="p-6"><Text size="small">Paid total</Text><Heading>{report.data.sales.paid_total_mmk.toLocaleString()} MMK</Heading></Container>
        <Container className="p-6"><Text size="small">Delivered / failed</Text><Heading>{report.data.delivery_performance.delivered_count} / {report.data.delivery_performance.failed_count}</Heading>
          <Text size="small">Average dispatch to delivery: {report.data.delivery_performance.average_dispatch_to_delivery_hours ?? "—"} hours</Text></Container>
      </div>
      <Container className="p-0"><div className="border-b border-ui-border-base p-6"><Heading level="h2">Best sellers</Heading></div>
        <Table><Table.Header><Table.Row><Table.HeaderCell>Product</Table.HeaderCell><Table.HeaderCell>Quantity</Table.HeaderCell><Table.HeaderCell>Revenue MMK</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>{report.data.top_products.map((item) => <Table.Row key={item.product_id}><Table.Cell>{item.title || item.product_id}</Table.Cell><Table.Cell>{item.quantity}</Table.Cell><Table.Cell>{item.revenue_mmk.toLocaleString()}</Table.Cell></Table.Row>)}</Table.Body></Table></Container>
      <Container className="p-0"><div className="border-b border-ui-border-base p-6"><Heading level="h2">Voucher usage</Heading></div>
        <Table><Table.Header><Table.Row><Table.HeaderCell>Code</Table.HeaderCell><Table.HeaderCell>Paid orders</Table.HeaderCell><Table.HeaderCell>Discount MMK</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>{report.data.voucher_usage.map((item) => <Table.Row key={item.code}><Table.Cell>{item.code}</Table.Cell><Table.Cell>{item.orders}</Table.Cell><Table.Cell>{item.discount_mmk.toLocaleString()}</Table.Cell></Table.Row>)}</Table.Body></Table></Container>
    </>}
    <Container className="p-0"><div className="flex items-center justify-between gap-4 border-b border-ui-border-base p-6"><div><Heading level="h2">Low stock</Heading><Text size="small">Available quantity at or below threshold</Text></div>
      <Input type="number" min={0} max={10000} className="w-24" value={threshold} onChange={(event) => { setThreshold(Math.max(0, Number(event.target.value))); setOffset(0) }} /></div>
      {stock.data && <><Table><Table.Header><Table.Row><Table.HeaderCell>SKU</Table.HeaderCell><Table.HeaderCell>Available</Table.HeaderCell></Table.Row></Table.Header>
        <Table.Body>{stock.data.items.map((item) => <Table.Row key={item.id}><Table.Cell>{item.sku || item.id}</Table.Cell><Table.Cell>{item.available_quantity}</Table.Cell></Table.Row>)}</Table.Body></Table>
        <div className="flex items-center justify-between p-6"><Text size="small">{stock.data.count} items</Text><div className="flex gap-2"><Button size="small" variant="secondary" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</Button><Button size="small" variant="secondary" disabled={offset + 30 >= stock.data.count} onClick={() => setOffset(offset + 30)}>Next</Button></div></div></>}
    </Container>
  </div>
}

export default MaxxReportsPage
