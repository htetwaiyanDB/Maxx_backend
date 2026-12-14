import Medusa, { FetchError } from "@medusajs/js-sdk"
import { EllipsisHorizontal, PencilSquare, Trash, UserGroup } from "@medusajs/icons"
import { Alert, Badge, Button, Container, Drawer, DropdownMenu, FocusModal, IconButton, Input, Label, Select, Table, Text, toast, usePrompt } from "@medusajs/ui"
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
const usernameFor = (user: User) => [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email.split("@")[0]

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
  const prompt = usePrompt()
  const [offset, setOffset] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [detailsUser, setDetailsUser] = useState<User | null>(null)
  const [editUsername, setEditUsername] = useState("")
  const [email, setEmail] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [newRoleId, setNewRoleId] = useState("")
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(timer)
  }, [search])

  const accessQuery = useQuery({ queryKey: ["custom-rbac-navigation-access"], queryFn: () => sdk.client.fetch<{ is_super_admin: boolean; permissions: string[] }>("/admin/rbac/me") })
  const canManageRoles = Boolean(accessQuery.data?.is_super_admin || accessQuery.data?.permissions.includes("rbac:manage"))
  const rolesQuery = useQuery({ queryKey: ["custom-rbac-roles"], queryFn: loadRoles, enabled: canManageRoles })
  const usersQuery = useQuery({
    queryKey: ["custom-rbac-users", offset, debouncedSearch],
    queryFn: () => {
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) })
      if (debouncedSearch) params.set("q", debouncedSearch)
      return sdk.client.fetch<UsersResponse>(`/admin/rbac/users?${params}`)
    },
  })
  const meQuery = useQuery({ queryKey: ["custom-rbac-me"], queryFn: () => sdk.admin.user.me() })
  const editingRolesQuery = useQuery({
    queryKey: ["custom-rbac-user-roles", editingUser?.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(editingUser!.id)}/roles`),
    enabled: Boolean(editingUser),
  })
  useEffect(() => {
    if (editingRolesQuery.data) setSelectedRoleIds(editingRolesQuery.data.roles.map((role) => role.id))
  }, [editingRolesQuery.data])

  const createUser = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/rbac/users", { method: "POST", body: { email: email.trim().toLowerCase(), first_name: username.trim(), password, role_id: newRoleId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] })
      setCreateOpen(false)
      setEmail("")
      setUsername("")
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
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-navigation-access"] }),
        queryClient.invalidateQueries({ queryKey: ["me-permissions"] }),
      ])
      setEditingUser(null)
      toast.success("User roles updated")
    },
    onError: (error) => toast.error(error.message),
  })
  const saveUser = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/rbac/users/${encodeURIComponent(detailsUser!.id)}`, { method: "POST", body: { first_name: editUsername.trim(), last_name: "" } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] })
      setDetailsUser(null)
      toast.success("User updated")
    },
    onError: (error) => toast.error(error.message),
  })
  const deleteUser = useMutation({
    mutationFn: (id: string) => sdk.client.fetch(`/admin/rbac/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: async () => {
      if (offset > 0 && usersQuery.data?.users.length === 1) setOffset(Math.max(0, offset - pageSize))
      await queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] })
      toast.success("User deleted")
    },
    onError: (error) => toast.error(error.message),
  })

  const confirmDelete = async (user: User) => {
    const confirmed = await prompt({ title: "Delete admin user?", description: `Delete ${user.email} and revoke their login access? This cannot be undone.`, variant: "danger", verificationText: user.email, confirmText: "Delete user" })
    if (confirmed) deleteUser.mutate(user.id)
  }

  const roles = rolesQuery.data ?? []
  const isSuperAdmin = Boolean(accessQuery.data?.is_super_admin)
  const error = accessQuery.error || rolesQuery.error || usersQuery.error
  const count = usersQuery.data?.count ?? 0
  return <Container className="p-0">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-border-base px-6 py-4">
      <div><Text size="large" weight="plus">Users</Text><Text size="small" className="text-ui-fg-subtle">Create accounts and manage custom roles.</Text></div>
      <div className="flex flex-wrap items-center gap-2"><Input aria-label="Search users" placeholder="Search users" value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0) }} />{isSuperAdmin && <Button size="small" onClick={() => setCreateOpen(true)}>Create user</Button>}</div>
    </div>
    {(accessQuery.isLoading || rolesQuery.isLoading || usersQuery.isLoading) && <Text size="small" className="block px-6 py-4">Loading users...</Text>}
    {error && <Alert variant="error" className="mx-6 my-4">{error instanceof FetchError && error.status === 403 ? "You do not have permission to view users and roles." : "Could not load users and roles."}</Alert>}
    {!error && !usersQuery.isLoading && !rolesQuery.isLoading && !accessQuery.isLoading && <>
      <div className="overflow-x-auto"><Table><Table.Header><Table.Row><Table.HeaderCell>Email</Table.HeaderCell><Table.HeaderCell>Username</Table.HeaderCell><Table.HeaderCell>Created At</Table.HeaderCell><Table.HeaderCell>Updated At</Table.HeaderCell><Table.HeaderCell>Custom Roles</Table.HeaderCell>{canManageRoles && <Table.HeaderCell>Action</Table.HeaderCell>}</Table.Row></Table.Header><Table.Body>
        {usersQuery.data?.users.map((user) => <Table.Row key={user.id}>
          <Table.Cell><Link to={`/settings/users/${user.id}`} className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover">{user.email}</Link></Table.Cell>
          <Table.Cell><Text size="small">{usernameFor(user)}</Text></Table.Cell>
          <Table.Cell><Text size="small" className="whitespace-nowrap">{formatDate(user.created_at)}</Text></Table.Cell>
          <Table.Cell><Text size="small" className="whitespace-nowrap">{formatDate(user.updated_at)}</Text></Table.Cell>
          <Table.Cell><div className="flex flex-wrap gap-1">{user.roles.length ? user.roles.map((role) => <Badge key={role.id} color={role.is_active ? "green" : "grey"}>{role.name}</Badge>) : <Text size="small" className="text-ui-fg-subtle">No role</Text>}</div></Table.Cell>
          {canManageRoles && <Table.Cell><DropdownMenu><DropdownMenu.Trigger asChild><IconButton size="small" variant="transparent" aria-label={`Actions for ${user.email}`}><EllipsisHorizontal /></IconButton></DropdownMenu.Trigger><DropdownMenu.Content align="end">
            {isSuperAdmin && <DropdownMenu.Item className="gap-x-2" onSelect={() => { setEditUsername(usernameFor(user)); setDetailsUser(user) }}><PencilSquare className="text-ui-fg-subtle" />Edit</DropdownMenu.Item>}
            {canManageRoles && <DropdownMenu.Item className="gap-x-2" onSelect={() => { setSelectedRoleIds([]); setEditingUser(user) }}><UserGroup className="text-ui-fg-subtle" />Assign roles</DropdownMenu.Item>}
            {isSuperAdmin && <><DropdownMenu.Separator /><DropdownMenu.Item className="gap-x-2 text-ui-fg-error" disabled={user.id === meQuery.data?.user.id || deleteUser.isPending} onSelect={() => { void confirmDelete(user) }}><Trash />Delete</DropdownMenu.Item></>}
          </DropdownMenu.Content></DropdownMenu></Table.Cell>}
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
            <div><Label htmlFor="rbac-user-username">Username</Label><Input id="rbac-user-username" value={username} onChange={(event) => setUsername(event.target.value)} maxLength={120} required /></div>
            <div><Label htmlFor="rbac-user-password">Password</Label><Input id="rbac-user-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required /><Text size="small" className="text-ui-fg-subtle">At least 12 characters. Share it through a secure channel.</Text></div>
            <div><Label>Role</Label><Select value={newRoleId} onValueChange={setNewRoleId}><Select.Trigger><Select.Value placeholder="Select a role" /></Select.Trigger><Select.Content>{roles.filter((role) => role.is_active).map((role) => <Select.Item key={role.id} value={role.id}>{role.name}</Select.Item>)}</Select.Content></Select></div>
          </FocusModal.Body>
          <FocusModal.Footer><Button size="small" type="submit" disabled={createUser.isPending || !newRoleId || !username.trim()} isLoading={createUser.isPending}>Create user</Button></FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>
    <Drawer open={Boolean(detailsUser)} onOpenChange={(open) => { if (!open) setDetailsUser(null) }}>
      <Drawer.Content><Drawer.Header><Drawer.Title>Edit {detailsUser?.email}</Drawer.Title></Drawer.Header>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); saveUser.mutate() }} className="flex min-h-0 flex-1 flex-col">
          <Drawer.Body className="flex flex-col gap-4 overflow-y-auto">
            <div><Label htmlFor="rbac-edit-username">Username</Label><Input id="rbac-edit-username" value={editUsername} onChange={(event) => setEditUsername(event.target.value)} maxLength={120} required /></div>
            <Text size="small" className="text-ui-fg-subtle">Login email and password stay the same.</Text>
          </Drawer.Body>
          <Drawer.Footer><Button size="small" type="submit" disabled={saveUser.isPending || !editUsername.trim()} isLoading={saveUser.isPending}>Save changes</Button></Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
    <Drawer open={Boolean(editingUser)} onOpenChange={(open) => { if (!open) setEditingUser(null) }}>
      <Drawer.Content><Drawer.Header><Drawer.Title>Roles for {editingUser?.email}</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto">{editingRolesQuery.isLoading ? <Text size="small">Loading roles...</Text> : <div className="flex flex-col gap-2">{roles.map((role) => <label key={role.id} className="flex items-center gap-2"><input type="checkbox" checked={selectedRoleIds.includes(role.id)} onChange={(event) => setSelectedRoleIds(event.target.checked ? [...selectedRoleIds, role.id] : selectedRoleIds.filter((id) => id !== role.id))} /><Text size="small">{role.name}</Text></label>)}</div>}</Drawer.Body>
        <Drawer.Footer><Button size="small" onClick={() => saveRoles.mutate()} disabled={saveRoles.isPending || editingRolesQuery.isLoading || Boolean(editingRolesQuery.error)} isLoading={saveRoles.isPending}>Save roles</Button></Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  </Container>
}
