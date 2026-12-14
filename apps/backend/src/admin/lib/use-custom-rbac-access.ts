import Medusa from "@medusajs/js-sdk"
import { useQuery } from "@tanstack/react-query"

type Access = { is_super_admin: boolean; permissions: string[] }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

export function useCustomRbacAccess(permission: string): boolean {
  const { data } = useQuery({
    queryKey: ["custom-rbac-navigation-access"],
    queryFn: () => sdk.client.fetch<Access>("/admin/rbac/me"),
    staleTime: 30_000,
  })
  return Boolean(data?.is_super_admin || data?.permissions.includes(permission))
}
