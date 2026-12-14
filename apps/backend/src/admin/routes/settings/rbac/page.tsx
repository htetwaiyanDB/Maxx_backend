import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Key } from "@medusajs/icons"
import Medusa, { FetchError } from "@medusajs/js-sdk"
import { Alert, Badge, Button, Container, Drawer, FocusModal, Input, Label, Select, Table, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState, type FormEvent } from "react"

type Permission = { id: string; code: string; resource: string; action: string; description: string | null }
type Role = { id: string; name: string; slug: string; is_active: boolean; permissions: { permission_id: string; permission: Permission }[] }
type Page<T> = { count: number; limit: number; offset: number } & T

const sdk = new Medusa({
  baseUrl: "/",
  debug: false,
  auth: { type: "session" },
})

const compactModalStyle = {
  inset: 0,
  margin: "auto",
  width: "min(600px, calc(100vw - 24px))",
  height: "fit-content",
  maxHeight: "calc(100dvh - 24px)",
}

async function allPages<T>(path: string, key: string): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; ; offset += 100) {
    const page = await sdk.client.fetch<Page<Record<string, T[]>>>(`${path}?limit=100&offset=${offset}`)
    rows.push(...page[key])
    if (rows.length >= page.count || page[key].length === 0) return rows
  }
}

function PermissionChecks({ permissions, selected, onChange }: { permissions: Permission[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const [filter, setFilter] = useState("")
  const visible = permissions.filter((permission) => permission.code.includes(filter.trim().toLowerCase()))
  return <div className="flex flex-col gap-3">
    <Input aria-label="Search permissions" placeholder="Search permissions" value={filter} onChange={(event) => setFilter(event.target.value)} />
    <Text size="small" className="text-ui-fg-subtle">{selected.length} selected · {visible.length} shown</Text>
    <div className="grid gap-2 sm:grid-cols-2">
      {visible.map((permission) => <label key={permission.id} className="flex items-center gap-2 rounded-md border border-ui-border-base px-3 py-2">
        <input type="checkbox" checked={selected.includes(permission.id)} onChange={(event) => onChange(event.target.checked ? [...selected, permission.id] : selected.filter((id) => id !== permission.id))} />
        <Text size="small">{permission.code}</Text>
      </label>)}
    </div>
  </div>
}

const RbacPage = () => {
  const queryClient = useQueryClient()
  const [userOffset, setUserOffset] = useState(0)
  const [roleOpen, setRoleOpen] = useState(false)
  const [permissionOpen, setPermissionOpen] = useState(false)
  const [createUserOpen, setCreateUserOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [editingUser, setEditingUser] = useState<{ id: string; email: string } | null>(null)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [resource, setResource] = useState("")
  const [action, setAction] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [newUserRoleId, setNewUserRoleId] = useState("")
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([])
  const [selectedRoles, setSelectedRoles] = useState<string[]>([])
  const [permissionFilter, setPermissionFilter] = useState("")

  const rolesQuery = useQuery({ queryKey: ["custom-rbac-roles"], queryFn: () => allPages<Role>("/admin/rbac/roles", "roles") })
  const permissionsQuery = useQuery({ queryKey: ["custom-rbac-permissions"], queryFn: () => allPages<Permission>("/admin/rbac/permissions", "permissions") })
  const usersQuery = useQuery({ queryKey: ["custom-rbac-users", userOffset], queryFn: () => sdk.admin.user.list({ limit: 25, offset: userOffset }) })
  const meQuery = useQuery({ queryKey: ["custom-rbac-me"], queryFn: () => sdk.admin.user.me() })
  const myRolesQuery = useQuery({
    queryKey: ["custom-rbac-my-roles", meQuery.data?.user.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(meQuery.data!.user.id)}/roles`),
    enabled: Boolean(meQuery.data?.user.id),
  })
  const userRolesQuery = useQuery({
    queryKey: ["custom-rbac-user-roles", editingUser?.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(editingUser!.id)}/roles`),
    enabled: Boolean(editingUser),
  })
  useEffect(() => {
    if (userRolesQuery.data) setSelectedRoles(userRolesQuery.data.roles.map((role) => role.id))
  }, [userRolesQuery.data])

  const createRole = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/rbac/roles", { method: "POST", body: { name: name.trim(), slug: slug.trim().toLowerCase(), permission_ids: selectedPermissions } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["custom-rbac-roles"] }); setRoleOpen(false); toast.success("Role created") },
    onError: (error) => toast.error(error.message),
  })
  const createPermission = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/rbac/permissions", { method: "POST", body: { resource: resource.trim().toLowerCase(), action: action.trim().toLowerCase(), code: `${resource.trim().toLowerCase()}:${action.trim().toLowerCase()}` } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["custom-rbac-permissions"] }); setPermissionOpen(false); toast.success("Permission created") },
    onError: (error) => toast.error(error.message),
  })
  const saveRolePermissions = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/rbac/roles/${encodeURIComponent(editingRole!.id)}/permissions`, { method: "POST", body: { permission_ids: selectedPermissions } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["custom-rbac-roles"] }); setEditingRole(null); toast.success("Permissions updated") },
    onError: (error) => toast.error(error.message),
  })
  const saveUserRoles = useMutation({
    mutationFn: () => sdk.client.fetch(`/admin/rbac/users/${encodeURIComponent(editingUser!.id)}/roles`, { method: "POST", body: { role_ids: selectedRoles } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["custom-rbac-user-roles", editingUser?.id] }); setEditingUser(null); toast.success("User roles updated") },
    onError: (error) => toast.error(error.message),
  })
  const createUser = useMutation({
    mutationFn: () => sdk.client.fetch("/admin/rbac/users", { method: "POST", body: { email: email.trim().toLowerCase(), password, role_id: newUserRoleId } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["custom-rbac-users"] }); setCreateUserOpen(false); setEmail(""); setPassword(""); setNewUserRoleId(""); toast.success("Admin user created") },
    onError: (error) => toast.error(error.message),
  })

  const roles = rolesQuery.data ?? []
  const permissions = permissionsQuery.data ?? []
  const isSuperAdmin = Boolean(myRolesQuery.data?.roles.some((role) => role.slug === "super-admin" && role.is_active))
  const isLoading = rolesQuery.isLoading || permissionsQuery.isLoading || usersQuery.isLoading
  const error = rolesQuery.error || permissionsQuery.error || usersQuery.error

  return <div className="flex flex-col gap-4">
    <Container className="p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div><Text size="large" weight="plus">Access control</Text><Text size="small" className="text-ui-fg-subtle">Manage roles, permissions, and admin user assignments.</Text></div>
        <div className="flex gap-2"><Button size="small" variant="secondary" onClick={() => setPermissionOpen(true)}>Add permission</Button><Button size="small" onClick={() => { setName(""); setSlug(""); setSelectedPermissions([]); setRoleOpen(true) }}>Add role</Button></div>
      </div>
      {isLoading && <Text size="small" className="px-6 py-4">Loading access data...</Text>}
      {error && <Alert variant="error" className="mx-6 mb-4">
        {error instanceof FetchError && error.status === 403
          ? "You do not have permission to manage access control."
          : error instanceof FetchError && (error.status ?? 0) >= 500
            ? `Access control failed on the server (${error.status}). Check the failed request in Network.`
            : "Could not load access data. Check the failed request in Network."}
      </Alert>}
    </Container>

    {!isLoading && !error && <>
      <Container className="p-0">
        <div className="border-b border-ui-border-base px-6 py-4"><Text size="small" weight="plus">Roles</Text></div>
        <Table><Table.Header><Table.Row><Table.HeaderCell>Role</Table.HeaderCell><Table.HeaderCell>Status</Table.HeaderCell><Table.HeaderCell>Permissions</Table.HeaderCell><Table.HeaderCell>Action</Table.HeaderCell></Table.Row></Table.Header><Table.Body>
          {roles.map((role) => <Table.Row key={role.id}><Table.Cell><Text size="small" weight="plus">{role.name}</Text><Text size="small" className="text-ui-fg-subtle">{role.slug}</Text></Table.Cell><Table.Cell><Badge color={role.is_active ? "green" : "grey"}>{role.is_active ? "Active" : "Inactive"}</Badge></Table.Cell><Table.Cell><Text size="small">{role.permissions?.map((grant) => grant.permission.code).join(", ") || "None"}</Text></Table.Cell><Table.Cell><Button size="small" variant="secondary" disabled={role.slug === "super-admin"} onClick={() => { setEditingRole(role); setSelectedPermissions(role.permissions?.map((grant) => grant.permission_id) ?? []) }}>Edit permissions</Button></Table.Cell></Table.Row>)}
        </Table.Body></Table>
      </Container>

      <Container className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ui-border-base px-6 py-4"><Text size="small" weight="plus">Available permissions ({permissions.length})</Text><Input aria-label="Filter available permissions" placeholder="Filter permissions" value={permissionFilter} onChange={(event) => setPermissionFilter(event.target.value)} /></div>
        <div className="grid gap-2 px-6 py-4 sm:grid-cols-2 lg:grid-cols-3">{permissions.filter((permission) => permission.code.includes(permissionFilter.trim().toLowerCase())).map((permission) => <Text size="small" key={permission.id}>{permission.code}</Text>)}</div>
      </Container>

      <Container className="p-0">
        <div className="flex items-center justify-between border-b border-ui-border-base px-6 py-4"><div><Text size="small" weight="plus">Admin users</Text><Text size="small" className="text-ui-fg-subtle">Create an account with an email, password, and role.</Text></div>{isSuperAdmin && <Button size="small" onClick={() => setCreateUserOpen(true)}>Create user</Button>}</div>
        <Table><Table.Header><Table.Row><Table.HeaderCell>Email</Table.HeaderCell><Table.HeaderCell>Action</Table.HeaderCell></Table.Row></Table.Header><Table.Body>
          {usersQuery.data?.users.map((user) => <Table.Row key={user.id}><Table.Cell><Text size="small">{user.email}</Text></Table.Cell><Table.Cell><Button size="small" variant="secondary" onClick={() => { setSelectedRoles([]); setEditingUser({ id: user.id, email: user.email }) }}>Assign roles</Button></Table.Cell></Table.Row>)}
        </Table.Body></Table>
        <div className="flex items-center justify-end gap-2 px-6 py-4"><Text size="small" className="text-ui-fg-subtle">{userOffset + 1}–{Math.min(userOffset + 25, usersQuery.data?.count ?? 0)} of {usersQuery.data?.count ?? 0}</Text><Button size="small" variant="secondary" disabled={userOffset === 0} onClick={() => setUserOffset(Math.max(0, userOffset - 25))}>Previous</Button><Button size="small" variant="secondary" disabled={userOffset + 25 >= (usersQuery.data?.count ?? 0)} onClick={() => setUserOffset(userOffset + 25)}>Next</Button></div>
      </Container>
    </>}

    <FocusModal open={roleOpen} onOpenChange={setRoleOpen}>
      <FocusModal.Content style={{ ...compactModalStyle, width: "min(720px, calc(100vw - 24px))" }}>
        <FocusModal.Header><FocusModal.Title>Create role</FocusModal.Title></FocusModal.Header>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); createRole.mutate() }} className="flex min-h-0 flex-col">
          <FocusModal.Body className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
            <div><Label htmlFor="rbac-role-name">Name</Label><Input id="rbac-role-name" value={name} onChange={(event) => setName(event.target.value)} required /></div>
            <div><Label htmlFor="rbac-role-slug">Slug</Label><Input id="rbac-role-slug" value={slug} onChange={(event) => setSlug(event.target.value)} required /></div>
            <Text size="small" weight="plus">Permissions</Text>
            <PermissionChecks permissions={permissions} selected={selectedPermissions} onChange={setSelectedPermissions} />
          </FocusModal.Body>
          <FocusModal.Footer><Button size="small" type="submit" disabled={createRole.isPending} isLoading={createRole.isPending}>Create</Button></FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>
    <FocusModal open={permissionOpen} onOpenChange={setPermissionOpen}>
      <FocusModal.Content style={compactModalStyle}>
        <FocusModal.Header><FocusModal.Title>Create permission</FocusModal.Title></FocusModal.Header>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); createPermission.mutate() }} className="flex min-h-0 flex-col">
          <FocusModal.Body className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
            <div><Label htmlFor="rbac-resource">Resource</Label><Input id="rbac-resource" value={resource} onChange={(event) => setResource(event.target.value)} placeholder="orders" required /></div>
            <div><Label htmlFor="rbac-action">Action</Label><Input id="rbac-action" value={action} onChange={(event) => setAction(event.target.value)} placeholder="approve" required /></div>
            <Text size="small" className="text-ui-fg-subtle">Code: {resource.trim().toLowerCase()}:{action.trim().toLowerCase()}</Text>
            <Text size="small" className="text-ui-fg-subtle">New feature read/write codes work on the matching Admin API routes. Other actions need a route guard that checks their code.</Text>
          </FocusModal.Body>
          <FocusModal.Footer><Button size="small" type="submit" disabled={createPermission.isPending} isLoading={createPermission.isPending}>Create</Button></FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>
    <FocusModal open={createUserOpen} onOpenChange={(open) => { setCreateUserOpen(open); if (!open) setPassword("") }}>
      <FocusModal.Content style={compactModalStyle}>
        <FocusModal.Header><FocusModal.Title>Create admin user</FocusModal.Title></FocusModal.Header>
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); if (newUserRoleId) createUser.mutate() }} className="flex min-h-0 flex-col">
          <FocusModal.Body className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
            <div><Label htmlFor="rbac-email">Email</Label><Input id="rbac-email" type="email" autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <div><Label htmlFor="rbac-password">Password</Label><Input id="rbac-password" type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required /><Text size="small" className="text-ui-fg-subtle">At least 12 characters. Share it with the user through a secure channel.</Text></div>
            <div><Label>Role</Label><Select value={newUserRoleId} onValueChange={setNewUserRoleId}><Select.Trigger><Select.Value placeholder="Select a role" /></Select.Trigger><Select.Content>{roles.filter((role) => role.is_active).map((role) => <Select.Item key={role.id} value={role.id}>{role.name}</Select.Item>)}</Select.Content></Select></div>
          </FocusModal.Body>
          <FocusModal.Footer><Button size="small" type="submit" disabled={createUser.isPending || !newUserRoleId} isLoading={createUser.isPending}>Create user</Button></FocusModal.Footer>
        </form>
      </FocusModal.Content>
    </FocusModal>

    <Drawer open={Boolean(editingRole)} onOpenChange={(open) => { if (!open) setEditingRole(null) }}><Drawer.Content><Drawer.Header><Drawer.Title>Permissions for {editingRole?.name}</Drawer.Title></Drawer.Header><Drawer.Body className="overflow-y-auto"><PermissionChecks permissions={permissions} selected={selectedPermissions} onChange={setSelectedPermissions} /></Drawer.Body><Drawer.Footer><Button size="small" onClick={() => saveRolePermissions.mutate()} disabled={saveRolePermissions.isPending} isLoading={saveRolePermissions.isPending}>Save permissions</Button></Drawer.Footer></Drawer.Content></Drawer>
    <Drawer open={Boolean(editingUser)} onOpenChange={(open) => { if (!open) setEditingUser(null) }}><Drawer.Content><Drawer.Header><Drawer.Title>Roles for {editingUser?.email}</Drawer.Title></Drawer.Header><Drawer.Body className="overflow-y-auto">{userRolesQuery.isLoading ? <Text size="small">Loading roles...</Text> : <div className="flex flex-col gap-2">{roles.map((role) => <label key={role.id} className="flex items-center gap-2"><input type="checkbox" checked={selectedRoles.includes(role.id)} onChange={(event) => setSelectedRoles(event.target.checked ? [...selectedRoles, role.id] : selectedRoles.filter((id) => id !== role.id))} /><Text size="small">{role.name}</Text></label>)}</div>}</Drawer.Body><Drawer.Footer><Button size="small" onClick={() => saveUserRoles.mutate()} disabled={saveUserRoles.isPending || userRolesQuery.isLoading || Boolean(userRolesQuery.error)} isLoading={saveUserRoles.isPending}>Save roles</Button></Drawer.Footer></Drawer.Content></Drawer>
  </div>
}

export const config = defineRouteConfig({ label: "Access Control", icon: Key })
export default RbacPage
