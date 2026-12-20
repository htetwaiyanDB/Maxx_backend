import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ShoppingBag } from "@medusajs/icons"
import {
  Alert,
  Badge,
  Button,
  Container,
  createDataTableColumnHelper,
  DataTable,
  Heading,
  Text,
  useDataTable,
} from "@medusajs/ui"
import type { DataTableFilter, DataTableFilteringState, DataTablePaginationState } from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  DELIVERY_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  badgeColorFor,
  formatAmount,
  formatDateTime,
  labelFor,
  toOptions,
} from "../../lib/maxx-order-labels"
import { useCustomRbacAccess } from "../../lib/use-custom-rbac-access"
import { useMaxxExport } from "../../lib/use-maxx-export"

/**
 * MaxX Orders: the staff list for orders placed on the MaxX storefront.
 *
 * MaxX checkout writes to the module's own `maxx_order` table instead of running
 * Medusa's `createOrderWorkflow`, so these rows never appear on the built-in
 * Orders page. The main Orders sidebar link redirects here through the
 * `order.list` widget. This page reads `GET /admin/maxx/orders` as the signed-in
 * Medusa admin user. New invited admins can use it without an ID allowlist.
 *
 * Clicking a row opens `routes/maxx-orders/[id]/page.tsx`, where the payment and
 * fulfilment actions live.
 */

type MaxxAdminOrder = {
  id: string
  display_id: string
  customer_name: string
  phone_number: string
  region: string
  township: string
  order_status: string
  payment_status: string
  delivery_status: string
  total_mmk: number
  item_count: number
  created_at: string | null
}

type MaxxOrderListResponse = {
  orders: MaxxAdminOrder[]
  count: number
  limit: number
  offset: number
}

const PAGE_SIZE = 20

function deliveryDetail(order: MaxxAdminOrder): string | null {
  const { order_status: orderStatus, delivery_status: deliveryStatus } = order
  if (!deliveryStatus || deliveryStatus === "unfulfilled" || deliveryStatus === orderStatus) return null
  if (orderStatus === "packed" && deliveryStatus === "ready_for_dispatch") return null
  if (orderStatus === "completed" && ["delivered", "delivered_collected", "completed"].includes(deliveryStatus)) return null
  if (["cancelled", "expired"].includes(orderStatus) && deliveryStatus !== "failed") return null
  return labelFor(DELIVERY_STATUS_LABELS, deliveryStatus)
}

function formatPlacedAt(value: string | null): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  const includeYear = date.getFullYear() !== new Date().getFullYear()
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    ...(includeYear ? { year: "numeric" as const } : {}),
    hour: "2-digit",
    minute: "2-digit",
  })
}

function toIsoDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value !== "string" || !value.trim()) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/**
 * The table state is the source of truth for the request, so a filtered or paged
 * view can be refreshed or exported with the exact same query string.
 */
function buildSearchParams(
  pagination: DataTablePaginationState,
  filtering: DataTableFilteringState,
  search: string
) {
  const params = new URLSearchParams()
  params.set("limit", String(pagination.pageSize))
  params.set("offset", String(pagination.pageIndex * pagination.pageSize))

  const term = search.trim()
  if (term) params.set("q", term)

  for (const key of ["order_status", "payment_status", "delivery_status"] as const) {
    const value = filtering[key]
    if (typeof value === "string" && value) params.set(key, value)
  }

  const createdAt = filtering.created_at
  if (createdAt && typeof createdAt === "object") {
    const range = createdAt as { $gte?: unknown; $lte?: unknown }
    const from = toIsoDate(range.$gte)
    const to = toIsoDate(range.$lte)
    if (from) params.set("from", from)
    if (to) params.set("to", to)
  }

  return params
}

async function fetchOrders(params: URLSearchParams): Promise<MaxxOrderListResponse> {
  const response = await fetch(`/admin/maxx/orders?${params.toString()}`, {
    credentials: "include",
    headers: { accept: "application/json" },
  })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { code?: string } | null
    throw new Error(body?.code ?? `MAX_ORDERS_REQUEST_FAILED_${response.status}`)
  }
  return (await response.json()) as MaxxOrderListResponse
}

const columnHelper = createDataTableColumnHelper<MaxxAdminOrder>()

const columns = [
  columnHelper.accessor("display_id", {
    header: "Order",
    cell: ({ row }) => (
      <div className="flex flex-col">
        <Text size="small" leading="compact" weight="plus">
          {row.original.display_id || row.original.id}
        </Text>
        {row.original.item_count > 1 ? (
          <Text size="xsmall" leading="compact" className="text-ui-fg-subtle">
            {row.original.item_count} items
          </Text>
        ) : null}
      </div>
    ),
  }),
  columnHelper.accessor("customer_name", {
    header: "Customer",
    cell: ({ row }) => (
      <div className="flex min-w-[150px] flex-col gap-y-0.5 py-0.5">
        <Text size="small" leading="compact" weight="plus">
          {row.original.customer_name?.trim() || row.original.phone_number || "—"}
        </Text>
        {row.original.phone_number && row.original.customer_name?.trim() ? (
          <Text size="xsmall" leading="compact" className="text-ui-fg-subtle tabular-nums">
            {row.original.phone_number}
          </Text>
        ) : null}
      </div>
    ),
  }),
  columnHelper.accessor("township", {
    header: "Deliver to",
    cell: ({ row }) => (
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {[row.original.township, row.original.region].filter(Boolean).join(", ") || "—"}
      </Text>
    ),
  }),
  columnHelper.accessor("order_status", {
    header: "Progress",
    cell: ({ row }) => (
      <div className="flex min-w-[115px] flex-col items-start gap-y-1">
        <Badge size="xsmall" color={badgeColorFor(row.original.order_status)}>
          {labelFor(ORDER_STATUS_LABELS, row.original.order_status)}
        </Badge>
        {deliveryDetail(row.original) ? (
          <Text size="xsmall" leading="compact" className="text-ui-fg-subtle">
            {deliveryDetail(row.original)}
          </Text>
        ) : null}
      </div>
    ),
  }),
  columnHelper.accessor("payment_status", {
    header: "Payment",
    cell: ({ row }) => {
      const status = row.original.payment_status
      if (status === "unpaid" || status === "payment_instructions_sent") {
        return (
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {status === "unpaid" && ["cancelled", "expired"].includes(row.original.order_status)
              ? "—"
              : labelFor(PAYMENT_STATUS_LABELS, status)}
          </Text>
        )
      }
      return (
        <Badge size="xsmall" color={badgeColorFor(status)}>
          {labelFor(PAYMENT_STATUS_LABELS, status)}
        </Badge>
      )
    },
  }),
  columnHelper.accessor("total_mmk", {
    header: "Total (MMK)",
    align: "right",
    cell: ({ row }) => (
      <Text size="small" leading="compact" weight="plus">
        {formatAmount(row.original.total_mmk)}
      </Text>
    ),
  }),
  columnHelper.accessor("created_at", {
    header: "Placed",
    cell: ({ row }) => (
      <Text size="small" leading="compact" className="text-ui-fg-subtle whitespace-nowrap" title={formatDateTime(row.original.created_at)}>
        {formatPlacedAt(row.original.created_at)}
      </Text>
    ),
  }),
]

function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
}

function daysAgo(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
}

const filters: DataTableFilter[] = [
  { id: "order_status", label: "Order status", type: "select", options: toOptions(ORDER_STATUS_LABELS) },
  { id: "payment_status", label: "Payment", type: "select", options: toOptions(PAYMENT_STATUS_LABELS) },
  { id: "delivery_status", label: "Delivery", type: "select", options: toOptions(DELIVERY_STATUS_LABELS) },
  {
    id: "created_at",
    label: "Date placed",
    type: "date",
    // Presets the filter menu offers; the calendar lets staff pick any range.
    options: [
      { label: "Today", value: { $gte: startOfToday() } },
      { label: "Last 7 days", value: { $gte: daysAgo(7) } },
      { label: "Last 30 days", value: { $gte: daysAgo(30) } },
    ],
  },
]

const MaxxOrdersPage = () => {
  const exportFile = useMaxxExport()
  const navigate = useNavigate()
  const canExport = useCustomRbacAccess("reports:write")
  const [search, setSearch] = useState("")
  const [filtering, setFiltering] = useState<DataTableFilteringState>({})
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })

  // A new filter or search term starts on the first page: page 3 of the previous
  // query is usually past the end of the new one.
  useEffect(() => {
    setPagination((current) => (current.pageIndex === 0 ? current : { ...current, pageIndex: 0 }))
  }, [search, filtering])

  const queryString = useMemo(
    () => buildSearchParams(pagination, filtering, search).toString(),
    [pagination, filtering, search]
  )

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["maxx-orders", queryString],
    queryFn: () => fetchOrders(new URLSearchParams(queryString)),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  })

  const table = useDataTable({
    data: data?.orders ?? [],
    columns,
    getRowId: (order) => order.id,
    rowCount: data?.count ?? 0,
    isLoading,
    // A row opens the order detail, where the payment and fulfilment actions live.
    onRowClick: (_event, order) => navigate(`/maxx-orders/${order.id}`),
    filters,
    filtering: { state: filtering, onFilteringChange: setFiltering },
    search: { state: search, onSearchChange: setSearch },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  const errorCode = error instanceof Error ? error.message : null
  const needsSignIn = errorCode === "STAFF_AUTH_REQUIRED"

  return (
    <Container className="divide-y p-0">
      <DataTable instance={table}>
        <DataTable.Toolbar className="flex flex-col items-stretch gap-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-y-0.5">
              <Heading level="h1">Store Orders</Heading>
              <Text size="small" className="text-ui-fg-subtle">Storefront orders</Text>
            </div>
            <div className="flex items-center gap-2">
              <Button size="small" variant="secondary" isLoading={isFetching} onClick={() => void refetch()}>
                Refresh
              </Button>
              {canExport && <Button size="small" variant="secondary" disabled={exportFile.isPending} onClick={() => exportFile.mutate({ kind: "orders", format: "csv", query: queryString })}>
                Export CSV
              </Button>}
              {canExport && <Button size="small" variant="secondary" disabled={exportFile.isPending} onClick={() => exportFile.mutate({ kind: "orders", format: "xlsx", query: queryString })}>
                Export Excel
              </Button>}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-ui-border-base pt-3">
            <div className="flex min-w-0 items-center gap-2">
              <DataTable.Search placeholder="Search order, name or phone" />
              <DataTable.FilterMenu tooltip="Filter orders" />
            </div>
            <Text size="small" className="text-ui-fg-subtle hidden whitespace-nowrap sm:block">
              {data?.count ?? 0} order{data?.count === 1 ? "" : "s"}
            </Text>
          </div>
        </DataTable.Toolbar>
        {needsSignIn ? (
          <div className="px-6 py-4">
            <Alert variant="warning">
              Your admin session expired. Sign in again to view store orders.
            </Alert>
          </div>
        ) : errorCode ? (
          <div className="px-6 py-4">
            <Alert variant="error">{errorCode}</Alert>
          </div>
        ) : null}
        <DataTable.Table />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

/**
 * Sits inside the built-in Orders section as the MaxX order list.
 *
 * `nested: "/orders"` keeps this submenu active after the main Orders link
 * redirects to `/maxx-orders`.
 */
export const config = defineRouteConfig({
  label: "Store Orders",
  icon: ShoppingBag,
  nested: "/orders",
  permissions: "orders:read",
})

export default MaxxOrdersPage
