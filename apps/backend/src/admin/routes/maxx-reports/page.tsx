import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Heading, Input, Table, Text } from "@medusajs/ui"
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

export const config = defineRouteConfig({ label: "MaxX Reports", icon: Tag })

const MaxxReportsPage = () => {
  const [threshold, setThreshold] = useState(5)
  const [offset, setOffset] = useState(0)
  const report = useQuery({ queryKey: ["maxx-reports"], queryFn: () => sdk.client.fetch<Report>("/admin/maxx/reports") })
  const stock = useQuery({ queryKey: ["maxx-low-stock", threshold, offset], queryFn: () => sdk.client.fetch<LowStock>(
    `/admin/maxx/reports/low-stock?threshold=${threshold}&limit=30&offset=${offset}`
  ) })
  return <div className="flex flex-col gap-4">
    <Container className="flex items-center justify-between p-6"><div><Heading>MaxX reports</Heading><Text size="small" className="text-ui-fg-subtle">Paid sales, product demand, voucher use and delivery results.</Text></div>
      <Button size="small" variant="secondary" onClick={() => { void report.refetch(); void stock.refetch() }}>Refresh</Button></Container>
    {(report.error || stock.error) && <Alert variant="error">Could not load all report data.</Alert>}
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
