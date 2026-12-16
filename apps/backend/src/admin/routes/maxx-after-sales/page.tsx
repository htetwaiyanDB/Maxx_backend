import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Heading, Table, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"

type Case = { id: string; order_id: string; case_type: string; status: string; notes: string | null; created_at: string }
const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

export const config = defineRouteConfig({ label: "MaxX After Sales", icon: Tag })

const AfterSalesPage = () => {
  const [offset, setOffset] = useState(0)
  const [status, setStatus] = useState("")
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["maxx-after-sales", offset, status],
    queryFn: () => sdk.client.fetch<{ cases: Case[]; count: number }>(
      `/admin/maxx/after-sales?limit=30&offset=${offset}${status ? `&status=${status}` : ""}`
    ),
  })
  return <Container className="p-0">
    <div className="flex items-center justify-between border-b border-ui-border-base px-6 py-4">
      <div><Heading>After sales cases</Heading><Text size="small" className="text-ui-fg-subtle">Track customer requests and their decisions.</Text></div>
      <Button size="small" variant="secondary" onClick={() => void refetch()}>Refresh</Button>
    </div>
    <div className="flex gap-2 px-6 py-4">{["", "open", "approved", "rejected"].map((value) =>
      <Button key={value} size="small" variant={status === value ? "primary" : "secondary"}
        onClick={() => { setStatus(value); setOffset(0) }}>{value || "All"}</Button>)}</div>
    {error && <Alert variant="error" className="mx-6">Could not load cases.</Alert>}
    {isLoading && <Text className="p-6">Loading...</Text>}
    {data && <>
      <Table><Table.Header><Table.Row><Table.HeaderCell>Order</Table.HeaderCell><Table.HeaderCell>Type</Table.HeaderCell><Table.HeaderCell>Status</Table.HeaderCell><Table.HeaderCell>Created</Table.HeaderCell></Table.Row></Table.Header>
        <Table.Body>{data.cases.map((entry) => <Table.Row key={entry.id}>
          <Table.Cell><Link className="text-ui-fg-interactive" to={`/maxx-orders/${entry.order_id}`}>{entry.order_id}</Link></Table.Cell>
          <Table.Cell>{entry.case_type}</Table.Cell><Table.Cell>{entry.status}</Table.Cell>
          <Table.Cell>{new Date(entry.created_at).toLocaleDateString()}</Table.Cell>
        </Table.Row>)}</Table.Body></Table>
      <div className="flex items-center justify-between px-6 py-4"><Text size="small">{data.count} total</Text><div className="flex gap-2">
        <Button size="small" variant="secondary" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</Button>
        <Button size="small" variant="secondary" disabled={offset + 30 >= data.count} onClick={() => setOffset(offset + 30)}>Next</Button>
      </div></div>
    </>}
  </Container>
}

export default AfterSalesPage
