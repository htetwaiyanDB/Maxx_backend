import Medusa, { FetchError } from "@medusajs/js-sdk"
import { Alert, Badge, Button, Container, Drawer, FocusModal, Input, Label, Select, Table, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"

type Role = { id: string; name: string; slug: string; is_active: boolean }
type User = { id: string; email: string; first_name: string | null; last_name: string | null; created_at: string; updated_at: string; roles: Role[] }
type UsersResponse = { users: User[]; count: number; limit: number; offset: number }
type RolesResponse = { roles: Role[]; count: number; limit: number; offset: number }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })
const pageSize = 25
const compactModalStyle = {
  inset: 0,
  margin: "auto",
  width: "min(600px, calc(100vw - 24px))",
  height: "fit-content",
  maxHeight: "calc(100dvh - 24px)",
}

const formatDate = (value: string) => new Date(value).toLocaleDateString()

async function loadRoles(): Promise<Role[]> {
  const roles: Role[] = []
  for (let offset = 0; ; offset += 100) {
    const page = await sdk.client.fetch<RolesResponse>(`/admin/rbac/roles?limit=100&offset=${offset}`)
    roles.push(...page.roles)
    if (roles.length >= page.count || page.roles.length === 0) return roles
  }
}

export const RbacUsersPanel = () => {
  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [email, setEmail] = useState("")
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [password, setPassword] = useState("")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [newRoleId, setNewRoleId] = useState("")
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const rolesQuery = useQuery({ queryKey: ["custom-rbac-roles"], queryFn: loadRoles })
  const usersQuery = useQuery({
    queryKey: ["custom-rbac-users", offset, debouncedSearch],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) })
      if (debouncedSearch) params.set("q", debouncedSearch)
      return sdk.client.fetch<UsersResponse>(`/admin/rbac/users?${params}`)
    },
  })
  const meQuery = useQuery({ queryKey: ["custom-rbac-me"], queryFn: () => sdk.admin.user.me() })
  const myRolesQuery = useQuery({
    queryKey: ["custom-rbac-my-roles", meQuery.data?.user.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(meQuery.data!.user.id)}/roles`),
    enabled: Boolean(meQuery.data?.user.id),
  })
  const editingRolesQuery = useQuery({
    queryKey: ["custom-rbac-user-roles", editingUser?.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(editingUser!.id)}/roles`),
    enabled: Boolean(editingUser),
  })
  useEffect(() => {
    if (editingRolesQuery.data) setSelectedRoleIds(editingRolesQuery.data.roles.map((role) => role.id))
  }, [editingRolesQuery.data])

  const createUser = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/rbac/users", { method: "POST", body: { email: email.trim().toLowerCase(), first_name: firstName.trim(), last_name: lastName.trim(), password, role_id: newRoleId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] })
      setCreateOpen(false)
      setEmail("")
      setFirstName("")
      setLastName("")
      setPassword("")
      setNewRoleId("")
      toast.success("Admin user created")
    },
    onError: (error) => toast.error(error.message),
  })
  const saveRoles = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/rbac/users/${encodeURIComponent(editingUser!.id)}/roles`, { method: "POST", body: { role_ids: selectedRoleIds } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] }),
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-user-roles", editingUser?.id] }),
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-my-roles"] }),
      ])
      setEditingUser(null)
      toast.success("User roles updated")
    },
    onError: (error) => toast.error(error.message),
  })

  const roles = rolesQuery.data ?? []
  const isSuperAdmin = Boolean(myRolesQuery.data?.roles.some((role) => role.slug === "super-admin" && role.is_active))
  const error = rolesQuery.error || usersQuery.error
  const count = usersQuery.data?.count ?? 0
  return <Container className="p-0">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-border-base px-6 py-4">
      <div><Text size="large" weight="plus">Users</Text><Text size="small" className="text-ui-fg-subtle">Create accounts and manage custom roles.</Text></div>
      <div className="flex flex-wrap items-center gap-2"><Input aria-label="Search users" placeholder="Search users" value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0) }} />{isSuperAdmin && <Button size="small" onClick={() => setCreateOpen(true)}>Create user</Button>}</div>
    </div>
    {(rolesQuery.isLoading || usersQuery.isLoading) && <Text size="small" className="block px-6 py-4">Loading users...</Text>}
    {error && <Alert variant="error" className="mx-6 my-4">{error instanceof FetchError && error.status === 403 ? "You do not have permission to view users and roles." : "Could not load users and roles."}</Alert>}
    {!error && !usersQuery.isLoading && !rolesQuery.isLoading && <>
      <div className="overflow-x-auto"><Table><Table.Header><Table.Row><Table.HeaderCell>Email</Table.HeaderCell><Table.HeaderCell>First Name</Table.HeaderCell><Table.HeaderCell>Last Name</Table.HeaderCell><Table.HeaderCell>Created At</Table.HeaderCell><Table.HeaderCell>Updated At</Table.HeaderCell><Table.HeaderCell>Custom Roles</Table.HeaderCell><Table.HeaderCell>Action</Table.HeaderCell></Table.Row></Table.Header><Table.Body>
        {usersQuery.data?.users.map((user) => <Table.Row key={user.id}>
          <Table.Cell><Link to={`/settings/users/${user.id}`} className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover">{user.email}</Link></Table.Cell>
          <Table.Cell><Text size="small">{user.first_name || "-"}</Text></Table.Cell>
          <Table.Cell><Text size="small">{user.last_name || "-"}</Text></Table.Cell>
          <Table.Cell><Text size="small" className="whitespace-nowrap">{formatDate(user.created_at)}</Text></Table.Cell>
          <Table.Cell><Text size="small" className="whitespace-nowrap">{formatDate(user.updated_at)}</Text></Table.Cell>
          <Table.Cell><div className="flex flex-wrap gap-1">{user.roles.length ? user.roles.map((role) => <Badge key={role.id} color={role.is_active ? "green" : "grey"}>{role.name}</Badge>) : <Text size="small" className="text-ui-fg-subtle">No role</Text>}</div></Table.Cell>
          <Table.Cell><Button size="small" variant="secondary" onClick={() => { setSelectedRoleIds([]); setEditingUser(user) }}>Assign roles</Button></Table.Cell>
        </Table.Row>)}
      </Table.Body></Table></div>
      <div className="flex items-center justify-end gap-2 px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{count ? offset + 1 : 0}-{Math.min(offset + pageSize, count)} of {count}</Text><Button size="small" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</Button><Button size="small" variant="secondary" disabled={offset + pageSize >= count} onClick={() => setOffset(offset + pageSize)}>Next</Button></div>
    </>}

    <FocusModal open={createOpen} onOpenChange={(open) => { setCreateOpen(open); if (!open) setPassword("") }}>
      <FocusModal.Content style={compactModalStyle}>
        <FocusModal.Header><FocusModal.Title>Create admin user</FocusModal.Title></FocusModal.Header>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (newRoleId) createUser.mutate() }} className="flex min-h-0 flex-col">
          <FocusModal.Body className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
            <div><Label htmlFor="rbac-user-email">Email</Label><Input id="rbac-user-email" type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <div><Label htmlFor="rbac-user-first-name">First name</Label><Input id="rbac-user-first-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} /></div>
            <div><Label htmlFor="rbac-user-last-name">Last name</Label><Input id="rbac-user-last-name" value={lastName} onChange={(event) => setLastName(event.target.value)} /></div>
            <div><Label htmlFor="rbac-user-password">Password</Label><Input id="rbac-user-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required /><Text size="small" className="text-ui-fg-subtle">At least 12 characters. Share it through a secure channel.</Text></div>
            <div><Label>Role</Label><Select value={newRoleId} onValueChange={setNewRoleId}><Select.Trigger><Select.Value placeholder="Select a role" /></Select.Trigger><Select.Content>{roles.filter((role) => role.is_active).map((role) => <Select.Item key={role.id} value={role.id}>{role.name}</Select.Item>)}</Select.Content></Select></div>
          </FocusModal.Body>
          <FocusModal.Footer><Button size="small" type="submit" disabled={createUser.isPending || !newRoleId} isLoading={createUser.isPending}>Create user</Button></FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>
    <Drawer open={Boolean(editingUser)} onOpenChange={(open) => { if (!open) setEditingUser(null) }}>
      <Drawer.Content><Drawer.Header><Drawer.Title>Roles for {editingUser?.email}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto">{editingRolesQuery.isLoading ? <Text size="small">Loading roles...</Text> : <div className="flex flex-col gap-2">{roles.map((role) => <label key={role.id} className="flex items-center gap-2"><input type="checkbox" checked={selectedRoleIds.includes(role.id)} onChange={(event) => setSelectedRoleIds(event.target.checked ? [...selectedRoleIds, role.id] : selectedRoleIds.filter((id) => id !== role.id))} /><Text size="small">{role.name}</Text></label>)}</div>}</Drawer.Body>
        <Drawer.Footer><Button size="small" onClick={() => saveRoles.mutate()} disabled={saveRoles.isPending || editingRolesQuery.isLoading || Boolean(editingRolesQuery.error)} isLoading={saveRoles.isPending}>Save roles</Button></Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  </Container>
}
