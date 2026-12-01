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

/**
 * MaxX Orders: the staff list for orders placed on the MaxX storefront.
 *
 * MaxX checkout writes to the module's own `maxx_order` table instead of running
 * Medusa's `createOrderWorkflow`, so these rows never appear on the built-in
 * Orders page. This page reads `GET /admin/maxx/orders`, which needs the signed-in
 * admin user id listed in `MAXX_ADMIN_USER_IDS` (or `MAXX_ORDER_STAFF_IDS`) in the
 * backend `.env`; without it the API answers 403 and the page says so.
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

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  awaiting_customer_confirmation: "Awaiting confirmation",
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  preparing: "Preparing",
  packed: "Packed",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
  expired: "Expired",
  returned: "Returned",
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: "Unpaid",
  payment_instructions_sent: "Instructions sent",
  verification_pending: "Checking transfer",
  payment_rejected: "Payment rejected",
  paid: "Paid",
  refund_pending: "Refund pending",
  refunded: "Refunded",
}

const DELIVERY_STATUS_LABELS: Record<string, string> = {
  unfulfilled: "Unfulfilled",
  ready_for_dispatch: "Ready for dispatch",
  dispatched: "Dispatched",
  in_transit: "In transit",
  arrived_at_gate: "Arrived at gate",
  ready_for_collection: "Ready for collection",
  delivered: "Delivered",
  delivered_collected: "Delivered (collected)",
  failed: "Delivery failed",
  completed: "Completed",
}

const BADGE_COLORS: Record<string, "grey" | "green" | "red" | "orange" | "blue" | "purple"> = {
  pending: "orange",
  awaiting_customer_confirmation: "orange",
  awaiting_payment: "orange",
  confirmed: "blue",
  preparing: "blue",
  packed: "blue",
  dispatched: "purple",
  completed: "green",
  cancelled: "red",
  expired: "grey",
  returned: "red",
  unpaid: "orange",
  payment_instructions_sent: "orange",
  verification_pending: "blue",
  payment_rejected: "red",
  paid: "green",
  refund_pending: "blue",
  refunded: "grey",
  unfulfilled: "grey",
  ready_for_dispatch: "orange",
  in_transit: "blue",
  arrived_at_gate: "blue",
  ready_for_collection: "blue",
  delivered: "green",
  delivered_collected: "green",
  failed: "red",
}

function toOptions(labels: Record<string, string>) {
  return Object.entries(labels).map(([value, label]) => ({ label, value }))
}

function formatAmount(amount: number) {
  return amount.toLocaleString("en-US")
}

function formatDate(value: string | null) {
  if (!value) return "—"
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return "—"
  return parsed.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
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
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {row.original.item_count} item{row.original.item_count === 1 ? "" : "s"}
        </Text>
      </div>
    ),
  }),
  columnHelper.accessor("customer_name", {
    header: "Customer",
    cell: ({ row }) => (
      <div className="flex flex-col">
        <Text size="small" leading="compact" weight="plus">
          {row.original.customer_name || "—"}
        </Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {row.original.phone_number}
        </Text>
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
    header: "Order status",
    cell: ({ row }) => (
      <Badge size="xsmall" color={BADGE_COLORS[row.original.order_status] ?? "grey"}>
        {ORDER_STATUS_LABELS[row.original.order_status] ?? row.original.order_status}
      </Badge>
    ),
  }),
  columnHelper.accessor("payment_status", {
    header: "Payment",
    cell: ({ row }) => (
      <Badge size="xsmall" color={BADGE_COLORS[row.original.payment_status] ?? "grey"}>
        {PAYMENT_STATUS_LABELS[row.original.payment_status] ?? row.original.payment_status}
      </Badge>
    ),
  }),
  columnHelper.accessor("delivery_status", {
    header: "Delivery",
    cell: ({ row }) => (
      <Badge size="xsmall" color={BADGE_COLORS[row.original.delivery_status] ?? "grey"}>
        {DELIVERY_STATUS_LABELS[row.original.delivery_status] ?? row.original.delivery_status}
      </Badge>
    ),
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
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {formatDate(row.original.created_at)}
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
  })

  const table = useDataTable({
    data: data?.orders ?? [],
    columns,
    getRowId: (order) => order.id,
    rowCount: data?.count ?? 0,
    isLoading,
    filters,
    filtering: { state: filtering, onFilteringChange: setFiltering },
    search: { state: search, onSearchChange: setSearch },
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  const errorCode = error instanceof Error ? error.message : null
  const needsAllowlist = errorCode === "MAXX_STAFF_PERMISSION_DENIED" || errorCode === "STAFF_AUTH_REQUIRED"

  return (
    <Container className="divide-y p-0">
      <DataTable instance={table}>
        <DataTable.Toolbar className="flex flex-col items-start justify-between gap-2 md:flex-row md:items-center">
          <div className="flex flex-col gap-y-1">
            <Heading level="h1">MaxX Orders</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Orders placed on the MaxX storefront. They are stored in the MaxX order table, so
              they never appear on the built-in Orders page.
            </Text>
          </div>
          <div className="flex items-center gap-x-2">
            <Button size="small" variant="secondary" isLoading={isFetching} onClick={() => void refetch()}>
              Refresh
            </Button>
            <Button size="small" variant="secondary" asChild>
              <a href={`/admin/maxx/reports/orders-csv?${queryString}`}>Export CSV</a>
            </Button>
            <DataTable.Search placeholder="Order number, phone or name" />
            <DataTable.FilterMenu tooltip="Filter orders" />
          </div>
        </DataTable.Toolbar>
        {needsAllowlist ? (
          <div className="px-6 py-4">
            <Alert variant="warning">
              Your admin user still needs read access: add your user id to MAXX_ADMIN_USER_IDS (or
              MAXX_ORDER_STAFF_IDS) in the backend .env, then restart the server.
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

export const config = defineRouteConfig({
  label: "MaxX Orders",
  icon: ShoppingBag,
  nested: "/orders",
})

export default MaxxOrdersPage
