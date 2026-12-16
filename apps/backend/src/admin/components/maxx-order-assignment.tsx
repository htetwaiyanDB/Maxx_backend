import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Heading, Input, Select, Text } from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useState } from "react"

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })
type User = { id: string; email: string; first_name: string | null; last_name: string | null }

export function MaxxOrderAssignment({ orderId, assignedStaffId, canEdit, onSaved }: {
  orderId: string; assignedStaffId: string | null; canEdit: boolean; onSaved: () => void
}) {
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState(assignedStaffId ?? "unassigned")
  const { data, error } = useQuery({
    queryKey: ["maxx-order-assignees", search],
    queryFn: () => sdk.client.fetch<{ users: User[]; count: number }>(`/admin/maxx/orders/assignees?q=${encodeURIComponent(search)}`),
    enabled: canEdit,
  })
  const save = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/maxx/orders/${encodeURIComponent(orderId)}/assign`, {
      method: "POST", body: { staff_id: selected === "unassigned" ? null : selected },
    }),
    onSuccess: onSaved,
  })
  return <Container className="flex flex-col gap-3 p-6">
    <Heading level="h2">Assigned staff</Heading>
    {!canEdit && <Text size="small">{assignedStaffId ?? "Unassigned"}</Text>}
    {canEdit && <>
      <Input placeholder="Search staff" value={search} onChange={(event) => setSearch(event.target.value)} />
      <Select value={selected} onValueChange={setSelected}>
        <Select.Trigger><Select.Value placeholder="Select staff" /></Select.Trigger>
        <Select.Content>
          <Select.Item value="unassigned">Unassigned</Select.Item>
          {assignedStaffId && !data?.users.some((user) => user.id === assignedStaffId) &&
            <Select.Item value={assignedStaffId}>{assignedStaffId}</Select.Item>}
          {data?.users.map((user) => <Select.Item key={user.id} value={user.id}>
            {[user.first_name, user.last_name].filter(Boolean).join(" ") || user.email}
          </Select.Item>)}
        </Select.Content>
      </Select>
      {error && <Alert variant="error">Could not load staff.</Alert>}
      {save.error && <Alert variant="error">Could not save assignment.</Alert>}
      <Button size="small" variant="secondary" disabled={save.isPending || selected === (assignedStaffId ?? "unassigned")}
        onClick={() => save.mutate()}>Save assignment</Button>
    </>}
  </Container>
}
