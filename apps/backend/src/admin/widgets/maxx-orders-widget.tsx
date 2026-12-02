import { defineWidgetConfig } from "@medusajs/admin-sdk"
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
import type { DataTablePaginationState } from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  DELIVERY_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  badgeColorFor,
  describeMaxxError,
  formatAmount,
  formatDateTime,
  labelFor,
} from "../lib/maxx-order-labels"

/**
 * PROTOTYPE: MaxX orders listed on the built-in Orders page.
 *
 * MaxX checkout writes to the module's own `maxx_order` table instead of running
 * `createOrderWorkflow`, so those rows can never be part of the Orders table
 * above. This widget puts the newest ones underneath it through the `order.list`
 * injection zone, so staff still find every order on one screen.
 *
 * The whole feature is this one file: delete it (and its row in
 * `src/admin/README.md`) to put the Orders page back to stock. Nothing else
 * imports it, and the full page at `/maxx-orders` keeps working either way.
 */

type MaxxOrderRow = {
  id: string
  display_id: string
  customer_name: string
  phone_number: string
  township: string
  region: string
  order_status: string
  payment_status: string
  delivery_status: string
  total_mmk: number
  item_count: number
  created_at: string | null
}

type MaxxOrderListResponse = {
  orders: MaxxOrderRow[]
  count: number
  limit: number
  offset: number
}

/** Enough rows to see what is waiting without turning the Orders page into a second list. */
const PAGE_SIZE = 5

async function fetchPage(pagination: DataTablePaginationState): Promise<MaxxOrderListResponse> {
  const params = new URLSearchParams({
    limit: String(pagination.pageSize),
    offset: String(pagination.pageIndex * pagination.pageSize),
  })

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

const columnHelper = createDataTableColumnHelper<MaxxOrderRow>()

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
      <Badge size="xsmall" color={badgeColorFor(row.original.order_status)}>
        {labelFor(ORDER_STATUS_LABELS, row.original.order_status)}
      </Badge>
    ),
  }),
  columnHelper.accessor("payment_status", {
    header: "Payment",
    cell: ({ row }) => (
      <Badge size="xsmall" color={badgeColorFor(row.original.payment_status)}>
        {labelFor(PAYMENT_STATUS_LABELS, row.original.payment_status)}
      </Badge>
    ),
  }),
  columnHelper.accessor("delivery_status", {
    header: "Delivery",
    cell: ({ row }) => (
      <Badge size="xsmall" color={badgeColorFor(row.original.delivery_status)}>
        {labelFor(DELIVERY_STATUS_LABELS, row.original.delivery_status)}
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
        {formatDateTime(row.original.created_at)}
      </Text>
    ),
  }),
]

const MaxxOrdersWidget = () => {
  const navigate = useNavigate()
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["maxx-orders-widget", pagination.pageIndex, pagination.pageSize],
    queryFn: () => fetchPage(pagination),
    placeholderData: keepPreviousData,
  })

  const table = useDataTable({
    data: data?.orders ?? [],
    columns,
    getRowId: (order) => order.id,
    rowCount: data?.count ?? 0,
    isLoading,
    // A row opens the MaxX order detail, where the payment and fulfilment actions live.
    onRowClick: (_event, order) => navigate(`/maxx-orders/${order.id}`),
    pagination: { state: pagination, onPaginationChange: setPagination },
  })

  const errorCode = error instanceof Error ? error.message : null
  const needsAllowlist = errorCode === "MAXX_STAFF_PERMISSION_DENIED" || errorCode === "STAFF_AUTH_REQUIRED"

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <Heading level="h2">MaxX orders</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Orders placed on the MaxX storefront are stored in their own table, so they are listed
            here instead of in the table above.
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <Button size="small" variant="secondary" isLoading={isFetching} onClick={() => void refetch()}>
            Refresh
          </Button>
          <Button size="small" variant="secondary" onClick={() => navigate("/maxx-orders")}>
            Open MaxX Orders
          </Button>
        </div>
      </div>
      {needsAllowlist ? (
        <div className="px-6 py-4">
          <Alert variant="warning">
            Your admin user still needs read access: add your user id to MAXX_ADMIN_USER_IDS (or
            MAXX_ORDER_STAFF_IDS) in the backend .env, then restart the server.
          </Alert>
        </div>
      ) : errorCode ? (
        <div className="px-6 py-4">
          <Alert variant="error">{describeMaxxError(errorCode)}</Alert>
        </div>
      ) : null}
      <DataTable instance={table}>
        <DataTable.Table
          emptyState={{
            empty: {
              heading: "No MaxX orders yet",
              description: "Orders placed on the MaxX storefront will show up here.",
            },
          }}
        />
        <DataTable.Pagination />
      </DataTable>
    </Container>
  )
}

/**
 * `order.list` is the zone at the end of the built-in Orders page. Admin users
 * can move or hide this card from the dashboard's layout settings, like any
 * other widget.
 */
export const config = defineWidgetConfig({
  zone: "order.list",
})

export default MaxxOrdersWidget
