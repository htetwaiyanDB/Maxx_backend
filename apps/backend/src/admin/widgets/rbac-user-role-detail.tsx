import { defineWidgetConfig } from "@medusajs/admin-sdk"
import Medusa, { FetchError } from "@medusajs/js-sdk"
import type { DetailWidgetProps, HttpTypes } from "@medusajs/framework/types"
import { Badge, Container, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"

type Role = { id: string; name: string; is_active: boolean }
const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

const RbacUserRoleDetail = ({ data }: DetailWidgetProps<HttpTypes.AdminUser>) => {
  const { data: result, error, isLoading } = useQuery({
    queryKey: ["custom-rbac-user-roles", data.id],
    queryFn: () => sdk.client.fetch<{ roles: Role[] }>(`/admin/rbac/users/${encodeURIComponent(data.id)}/roles`),
  })
  if (error instanceof FetchError && error.status === 403) return null
  return <Container className="p-0">
    <div className="border-b border-ui-border-base px-6 py-4"><Text size="small" weight="plus">Custom roles</Text></div>
    <div className="flex flex-wrap gap-2 px-6 py-4">
      {isLoading && <Text size="small" className="text-ui-fg-subtle">Loading roles...</Text>}
      {error && <Text size="small" className="text-ui-fg-error">Could not load roles.</Text>}
      {!error && !isLoading && (result?.roles.length ? result.roles.map((role) => <Badge key={role.id} color={role.is_active ? "green" : "grey"}>{role.name}</Badge>) : <Text size="small" className="text-ui-fg-subtle">No role</Text>)}
    </div>
  </Container>
}

export const config = defineWidgetConfig({ zone: "user.details" })

export default RbacUserRoleDetail
