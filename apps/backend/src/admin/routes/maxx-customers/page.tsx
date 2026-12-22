import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Alert,
  Button,
  Container,
  createDataTableColumnHelper,
  DataTable,
  Heading,
  Text,
  useDataTable,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useCustomRbacAccess } from "../../lib/use-custom-rbac-access"
import type { DataTablePaginationState } from "@medusajs/ui"
import { customerContact, customerName, type CustomerRow } from "../../lib/customer-display"
import { sdk } from "../../lib/client"

type CustomerResponse = {
  customers: CustomerRow[]
  count: number
}

const PAGE_SIZE = 20
const columnHelper = createDataTableColumnHelper<CustomerRow>()

const columns = [
  columnHelper.accessor("email", {
    header: "Email / phone",
    cell: ({ row }) => {
      const contact = customerContact(row.original)
      return contact.kind === "empty" ? (
        <Text size="small" className="text-ui-fg-subtle">-</Text>
      ) : (
        <a
          href={`${contact.kind === "email" ? "mailto" : "tel"}:${contact.value}`}
          className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover"
          onClick={(event) => event.stopPropagation()}
        >
          {contact.value}
        </a>
      )
    },
  }),
  columnHelper.display({
    id: "name",
    header: "Name",
    cell: ({ row }) => <Text size="small">{customerName(row.original)}</Text>,
  }),
  columnHelper.accessor("has_account", {
    header: "Account",
    cell: ({ row }) => <Text size="small" className="text-ui-fg-subtle">{row.original.has_account ? "Registered" : "Guest"}</Text>,
  }),
  columnHelper.accessor("created_at", {
    header: "First seen",
    cell: ({ row }) => <Text size="small" className="text-ui-fg-subtle">{row.original.created_at ? new Date(row.original.created_at).toLocaleDateString() : "-"}</Text>,
  }),
]

async function fetchCustomers(queryString: string): Promise<CustomerResponse> {
  return sdk.client.fetch<CustomerResponse>(`/admin/customers?${queryString}`)
}

const MaxxCustomersPage = () => {
  const canWrite = useCustomRbacAccess("customers:write")
  const navigate = useNavigate()
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [pagination, setPagination] = useState<DataTablePaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE })

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    setPagination((current) => current.pageIndex === 0 ? current : { ...current, pageIndex: 0 })
  }, [debouncedSearch])

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      fields: "+*addresses",
      limit: String(pagination.pageSize),
      offset: String(pagination.pageIndex * pagination.pageSize),
    })
    if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim())
    return params.toString()
  }, [pagination, debouncedSearch])

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["maxx-customers", queryString],
    queryFn: () => fetchCustomers(queryString),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })

  const table = useDataTable({
    data: data?.customers ?? [],
    columns,
    getRowId: (customer) => customer.id,
    rowCount: data?.count ?? 0,
    isLoading,
    onRowClick: (_event, customer) => navigate(`/customers/${customer.id}`),
    search: { state: search, onSearchChange: setSearch },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  return (
    <Container className="divide-y p-0">
      <DataTable instance={table}>
        <DataTable.Toolbar className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
          <Heading level="h1">Customers</Heading>
          <div className="flex flex-wrap items-center gap-2">
            {canWrite && <Button size="small" variant="secondary" onClick={() => navigate("/customers/create")}>Create</Button>}
            <DataTable.Search placeholder="Search customers" />
          </div>
        </DataTable.Toolbar>
        {isFetching && !isLoading ? <Text size="small" role="status" className="px-6 py-2 text-ui-fg-subtle">Updating customers…</Text> : null}
        {error ? <div className="px-6 py-4"><Alert variant="error">Could not load customers.</Alert></div> : null}
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

export const config = defineRouteConfig({ label: "Customer accounts", nested: "/customers", permissions: "customer:read" })

export default MaxxCustomersPage
