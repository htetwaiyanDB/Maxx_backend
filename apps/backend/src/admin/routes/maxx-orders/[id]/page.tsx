import {
  ArrowPath,
  CheckCircle,
  Clock,
  CreditCard,
  CurrencyDollar,
  DocumentText,
  EllipsisHorizontal,
  Receipt,
  TruckFast,
  XCircle,
} from "@medusajs/icons"
import {
  Alert,
  Button,
  Container,
  Copy,
  DropdownMenu,
  Heading,
  IconButton,
  Skeleton,
  Text,
  Tooltip,
} from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Fragment, useState } from "react"
import type { ReactNode } from "react"
import { useParams } from "react-router-dom"
import {
  ActivitySection,
  CustomerSection,
  DeliveryAddressSection,
  FulfillmentSection,
  MaxxStatusBadge,
  OrderSummarySection,
  PaymentProofSection,
  PaymentSection,
} from "../../../components/maxx-order-sections"
import { fetchMaxxOrderDetail } from "../../../lib/maxx-order-api"
import {
  ACTION_BLOCKED_HINTS,
  ACTION_LABELS,
  DELIVERY_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  describeMaxxError,
  formatDateTime,
} from "../../../lib/maxx-order-labels"
import type { MaxxOrderDetail, MaxxStaffAction } from "../../../lib/maxx-order-types"
import { MaxxOrderActionModal } from "./action-form"

/**
 * MaxX order detail: the screen the staff action routes were written for.
 *
 * The list page only reads `GET /admin/maxx/orders`, so before this page existed
 * there was no way to open an order: payment verification, packing, dispatch and
 * cancellation were API-only.
 *
 * The layout is the built-in order page's, not a bespoke one: a general card with
 * the number, the three statuses and a `...` action menu, then a two column grid
 * (`xl:grid-cols-[minmax(0,1fr)_440px]`) of `Container` sections with
 * `divide-y divide-dashed` rows. Every action posts to `/admin/maxx/orders/:id/*`
 * and is enabled from `allowed_actions`, which the backend derives from the same
 * guards those routes enforce; a blocked action stays in the menu with its reason
 * as a second line, so the screen explains the flow without a wall of hints.
 *
 * No `config` export on purpose: the page is reached by clicking a row, and a
 * config would add a second "MaxX Orders" entry to the sidebar.
 */

/** The menu follows the order's own flow: confirm, pay, prepare, ship. */
const ACTION_GROUPS: { label: string; actions: MaxxStaffAction[] }[] = [
  {
    label: "Delivery",
    actions: ["confirm_details", "stage_preparing", "stage_packed", "dispatch", "update_delivery"],
  },
  { label: "Payment", actions: ["verify_payment", "submit_payment_proof", "resolve_refund"] },
  { label: "Order", actions: ["cancel"] },
]

const ACTION_ICONS: Record<MaxxStaffAction, ReactNode> = {
  confirm_details: <CheckCircle />,
  verify_payment: <CreditCard />,
  submit_payment_proof: <Receipt />,
  stage_preparing: <Clock />,
  stage_packed: <DocumentText />,
  dispatch: <TruckFast />,
  update_delivery: <ArrowPath />,
  resolve_refund: <CurrencyDollar />,
  cancel: <XCircle />,
}

function OrderActionMenu({
  order,
  onPick,
}: {
  order: MaxxOrderDetail
  onPick: (action: MaxxStaffAction) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger asChild>
        <Button size="small" variant="secondary">
          Actions
          <EllipsisHorizontal />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="min-w-[280px]">
        {ACTION_GROUPS.map((group, index) => (
          <Fragment key={group.label}>
            {index > 0 ? <DropdownMenu.Separator /> : null}
            <DropdownMenu.Label className="px-2 py-1.5">{group.label}</DropdownMenu.Label>
            {group.actions.map((action) => {
              const state = order.allowed_actions[action]
              const reason = state.reason ? (ACTION_BLOCKED_HINTS[state.reason] ?? state.reason) : null

              return (
                <DropdownMenu.Item
                  key={action}
                  disabled={!state.allowed}
                  onSelect={() => onPick(action)}
                  className="gap-x-2"
                >
                  <span className={state.allowed ? "text-ui-fg-subtle" : "text-ui-fg-disabled"}>
                    {ACTION_ICONS[action]}
                  </span>
                  <span className="flex flex-col">
                    <span>{ACTION_LABELS[action]}</span>
                    {reason ? <span className="txt-compact-xsmall text-ui-fg-muted">{reason}</span> : null}
                  </span>
                </DropdownMenu.Item>
              )
            })}
          </Fragment>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  )
}


const MaxxOrderDetailPage = () => {
  const { id = "" } = useParams<{ id: string }>()
  const [activeAction, setActiveAction] = useState<MaxxStaffAction | null>(null)

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["maxx-order", id],
    queryFn: () => fetchMaxxOrderDetail(id),
    enabled: Boolean(id),
  })

  const errorCode = error instanceof Error ? error.message : null

  if (isLoading) {
    return (
      <div className="flex flex-col gap-y-3">
        <Container className="flex items-center justify-between px-6 py-4">
          <div className="flex flex-col gap-y-2">
            <Skeleton className="h-6 w-64" />
            <Skeleton className="h-4 w-44" />
          </div>
          <Skeleton className="h-7 w-28" />
        </Container>
        <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 xl:grid-cols-[minmax(0,1fr)_440px]">
          <Container className="h-72" />
          <Container className="h-72" />
        </div>
      </div>
    )
  }

  if (errorCode || !data) {
    return (
      <Container className="flex flex-col items-start gap-y-4 p-6">
        <Heading>MaxX order</Heading>
        <Alert variant="error">{describeMaxxError(errorCode ?? "MAX_ORDERS_REQUEST_FAILED")}</Alert>
        <Button size="small" variant="secondary" onClick={() => void refetch()}>
          Try again
        </Button>
      </Container>
    )
  }

  const { order, timeline, options, payment_methods, payment_methods_error } = data
  const displayId = order.display_id || order.id

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <div className="flex items-center gap-x-1">
            <Heading>{displayId}</Heading>
            <Copy content={displayId} className="text-ui-fg-muted" />
          </div>
          <Text size="small" className="text-ui-fg-subtle">
            Placed {formatDateTime(order.created_at)} - {order.item_count} item
            {order.item_count === 1 ? "" : "s"}
          </Text>
        </div>
        <div className="flex items-center gap-x-4">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <MaxxStatusBadge status={order.order_status} labels={ORDER_STATUS_LABELS} />
            <MaxxStatusBadge status={order.payment_status} labels={PAYMENT_STATUS_LABELS} />
            <MaxxStatusBadge status={order.delivery_status} labels={DELIVERY_STATUS_LABELS} />
          </div>
          <Tooltip content="Refresh">
            <IconButton size="small" onClick={() => void refetch()} disabled={isFetching}>
              <ArrowPath className={isFetching ? "animate-spin" : undefined} />
            </IconButton>
          </Tooltip>
          <OrderActionMenu order={order} onPick={setActiveAction} />
        </div>
      </Container>

      <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="flex w-full min-w-0 flex-col gap-y-3">
          <OrderSummarySection order={order} />
          <PaymentSection
            order={order}
            paymentMethods={payment_methods}
            paymentMethodsError={payment_methods_error}
          />
          <FulfillmentSection order={order} />
        </div>
        <div className="flex w-full flex-col gap-y-3">
          <CustomerSection order={order} />
          <DeliveryAddressSection order={order} />
          <PaymentProofSection order={order} />
          <ActivitySection timeline={timeline} />
        </div>
      </div>

      <MaxxOrderActionModal
        action={activeAction}
        order={order}
        options={options}
        paymentMethods={payment_methods}
        paymentMethodsError={payment_methods_error}
        onClose={() => setActiveAction(null)}
        onSaved={() => {
          setActiveAction(null)
          void refetch()
        }}
      />
    </div>
  )
}

export default MaxxOrderDetailPage
