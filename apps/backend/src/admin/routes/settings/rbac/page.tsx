import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ChevronDownMini, ChevronRightMini, Key } from "@medusajs/icons"
import Medusa, { FetchError } from "@medusajs/js-sdk"
import { Alert, Badge, Button, Checkbox, Container, Drawer, FocusModal, IconButton, Input, Label, Table, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent } from "react"
import { RbacUsersPanel } from "../../../components/rbac-users-panel"
import { permissionAreaForResource, permissionAreas } from "../../../lib/rbac-permission-areas"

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

function groupPermissions(permissions: Permission[]): [string, Permission[]][] {
  const grouped = new Map<string, Permission[]>()
  for (const permission of permissions) {
    const items = grouped.get(permission.resource) ?? []
    items.push(permission)
    grouped.set(permission.resource, items)
  }
  return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right))
}

function permissionSections(groups: [string, Permission[]][]) {
  return permissionAreas.map((area) => ({
    ...area,
    groups: groups.filter(([resource]) => permissionAreaForResource(resource) === area.id),
  })).filter((area) => area.groups.length > 0)
}

function PermissionChecks({ permissions, selected, onChange }: { permissions: Permission[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const [filter, setFilter] = useState("")
  const [expanded, setExpanded] = useState<string[]>([])
  const term = filter.trim().toLowerCase()
  const groups = groupPermissions(permissions)
    .filter(([resource, items]) => resource.toLowerCase().includes(term) || items.some((item) => item.code.toLowerCase().includes(term)))
  const sections = permissionSections(groups)

  function toggleGroup(items: Permission[], checked: boolean) {
    const next = new Set(selected)
    for (const item of items) {
      if (checked) next.add(item.id)
      else next.delete(item.id)
    }
    onChange([...next])
  }

  return <div className="flex flex-col gap-3">
    <Input aria-label="Search permissions" placeholder="Search resources or actions" value={filter} onChange={(event) => setFilter(event.target.value)} />
    <Text size="small" className="text-ui-fg-subtle">{selected.length} of {permissions.length} permissions selected · {groups.length} groups shown</Text>
    {sections.map((section) => <section key={section.id} className="flex flex-col gap-2" aria-label={section.title}>
      <div>
        <Text size="small" leading="compact" weight="plus">{section.title}</Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">{section.description}</Text>
      </div>
      <div className="grid items-start gap-2 sm:grid-cols-2">
      {section.groups.map(([resource, items]) => {
        const selectedCount = items.filter((item) => selected.includes(item.id)).length
        const isExpanded = expanded.includes(resource)
        return <div key={resource} className="rounded-md border border-ui-border-base bg-ui-bg-base">
          <div className="flex items-center gap-2 px-3 py-2">
            <Checkbox
              id={`permission-group-${resource}`}
              checked={selectedCount === items.length ? true : selectedCount > 0 ? "indeterminate" : false}
              onCheckedChange={(checked) => toggleGroup(items, checked === true)}
              aria-label={`Select all ${resource} permissions`}
            />
            <Label htmlFor={`permission-group-${resource}`} className="min-w-0 flex-1 cursor-pointer truncate" title={resource}>{resource}</Label>
            <Text size="xsmall" className="shrink-0 text-ui-fg-subtle">{selectedCount}/{items.length}</Text>
            <IconButton size="small" variant="transparent" type="button" aria-label={`${isExpanded ? "Hide" : "Show"} ${resource} actions`} aria-expanded={isExpanded} aria-controls={`permission-actions-${resource}`} onClick={() => setExpanded(isExpanded ? expanded.filter((name) => name !== resource) : [...expanded, resource])}>
              {isExpanded ? <ChevronDownMini /> : <ChevronRightMini />}
            </IconButton>
          </div>
          {isExpanded && <div id={`permission-actions-${resource}`} className="flex flex-col gap-2 border-t border-ui-border-base px-3 py-2">
            {items.map((permission) => <div key={permission.id} className="flex items-center gap-2">
              <Checkbox id={`permission-${permission.id}`} checked={selected.includes(permission.id)} onCheckedChange={(checked) => onChange(checked === true ? [...selected, permission.id] : selected.filter((id) => id !== permission.id))} />
              <Label htmlFor={`permission-${permission.id}`} className="cursor-pointer">{permission.code}</Label>
            </div>)}
          </div>}
        </div>
      })}
      </div>
    </section>)}
    {!groups.length && <Text size="small" className="text-ui-fg-subtle">No matching permissions.</Text>}
  </div>
}

function PermissionCatalog({ permissions }: { permissions: Permission[] }) {
  const [filter, setFilter] = useState("")
  const term = filter.trim().toLowerCase()
  const groups = groupPermissions(permissions)
    .map(([resource, items]) => [resource, items.filter((item) => item.code.toLowerCase().includes(term))] as const)
    .filter(([, items]) => items.length > 0)
  const sections = permissionSections(groups.map(([resource, items]) => [resource, items] as [string, Permission[]]))

  return <div className="flex flex-col gap-4">
    <Input aria-label="Search available permissions" placeholder="Search resource or action" value={filter} onChange={(event) => setFilter(event.target.value)} />
    <Text size="small" className="text-ui-fg-subtle">{groups.length} of {groupPermissions(permissions).length} resources shown</Text>
    <Text size="small" className="text-ui-fg-subtle">The Dashboard home has no separate permission. These permissions control pages and actions inside Admin.</Text>
    {sections.map((section) => <section key={section.id} className="flex flex-col gap-2" aria-label={section.title}>
      <div>
        <Text size="small" leading="compact" weight="plus">{section.title}</Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">{section.description}</Text>
      </div>
      <div className="divide-y divide-ui-border-base rounded-md border border-ui-border-base">
      {section.groups.map(([resource, items]) => <div key={resource} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <Text size="small" weight="plus" className="min-w-0 break-words">{resource}</Text>
        <div className="flex flex-wrap gap-1.5">{items.map((item) => <Badge key={item.id} color="grey" title={item.code}>{item.action}</Badge>)}</div>
      </div>)}
      </div>
    </section>)}
    {!groups.length && <Text size="small" className="text-ui-fg-subtle">No matching permissions.</Text>}
  </div>
}

const RbacPage = () => {
  const queryClient = useQueryClient()
  const [roleOpen, setRoleOpen] = useState(false)
  const [permissionOpen, setPermissionOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<Role | null>(null)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [resource, setResource] = useState("")
  const [action, setAction] = useState("")
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([])

  const rolesQuery = useQuery({ queryKey: ["custom-rbac-roles"], queryFn: () => allPages<Role>("/admin/rbac/roles", "roles") })
  const permissionsQuery = useQuery({ queryKey: ["custom-rbac-permissions"], queryFn: () => allPages<Permission>("/admin/rbac/permissions", "permissions") })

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
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-roles"] }),
        queryClient.invalidateQueries({ queryKey: ["custom-rbac-navigation-access"] }),
        queryClient.invalidateQueries({ queryKey: ["me-permissions"] }),
      ])
      setEditingRole(null)
      toast.success("Permissions updated")
    },
    onError: (error) => toast.error(error.message),
  })

  const roles = rolesQuery.data ?? []
  const permissions = permissionsQuery.data ?? []
  const isLoading = rolesQuery.isLoading || permissionsQuery.isLoading
  const error = rolesQuery.error || permissionsQuery.error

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
          {roles.map((role) => {
            const grants = role.permissions ?? []
            const resourceCount = new Set(grants.map((grant) => grant.permission.resource)).size
            return <Table.Row key={role.id}>
              <Table.Cell><Text size="small" weight="plus">{role.name}</Text><Text size="small" className="text-ui-fg-subtle">{role.slug}</Text></Table.Cell>
              <Table.Cell><Badge color={role.is_active ? "green" : "grey"}>{role.is_active ? "Active" : "Inactive"}</Badge></Table.Cell>
              <Table.Cell><Text size="small">{role.slug === "super-admin" ? "Full access" : grants.length ? `${grants.length} permissions across ${resourceCount} resources` : "No permissions"}</Text></Table.Cell>
              <Table.Cell><Button size="small" variant="secondary" disabled={role.slug === "super-admin"} onClick={() => { setEditingRole(role); setSelectedPermissions(grants.map((grant) => grant.permission_id)) }}>Edit permissions</Button></Table.Cell>
            </Table.Row>
          })}
        </Table.Body></Table>
      </Container>

      <Container className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Text size="small" weight="plus">Available permissions</Text>
          <Text size="small" className="text-ui-fg-subtle">{permissions.length} permissions across {groupPermissions(permissions).length} resources</Text>
        </div>
        <Button size="small" variant="secondary" onClick={() => setCatalogOpen(true)}>Browse permissions</Button>
      </Container>

      <RbacUsersPanel />
    </>}

    <Drawer open={catalogOpen} onOpenChange={setCatalogOpen}>
      <Drawer.Content>
        <Drawer.Header><Drawer.Title>Available permissions</Drawer.Title></Drawer.Header>
        <Drawer.Body className="overflow-y-auto"><PermissionCatalog permissions={permissions} /></Drawer.Body>
      </Drawer.Content>
    </Drawer>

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

    <Drawer open={Boolean(editingRole)} onOpenChange={(open) => { if (!open) setEditingRole(null) }}><Drawer.Content><Drawer.Header><Drawer.Title>Permissions for {editingRole?.name}</Drawer.Title></Drawer.Header><Drawer.Body className="overflow-y-auto"><PermissionChecks permissions={permissions} selected={selectedPermissions} onChange={setSelectedPermissions} /></Drawer.Body><Drawer.Footer><Button size="small" onClick={() => saveRolePermissions.mutate()} disabled={saveRolePermissions.isPending} isLoading={saveRolePermissions.isPending}>Save permissions</Button></Drawer.Footer></Drawer.Content></Drawer>
  </div>
}

export const config = defineRouteConfig({ label: "Access Control", icon: Key, permissions: "rbac:manage" })
export default RbacPage
