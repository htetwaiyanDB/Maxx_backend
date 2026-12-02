import { ArrowLeftMini } from "@medusajs/icons"
import { Alert, Badge, Button, Container, Heading, IconButton, Skeleton, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import {
  DeliverySection,
  OrderItems,
  OrderSummary,
  PaymentSection,
  TimelineSection,
} from "../../../components/maxx-order-sections"
import { fetchMaxxOrderDetail } from "../../../lib/maxx-order-api"
import {
  ACTION_BLOCKED_HINTS,
  ACTION_LABELS,
  DELIVERY_PREFERENCE_LABELS,
  DELIVERY_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  badgeColorFor,
  describeMaxxError,
  formatDateTime,
  labelFor,
} from "../../../lib/maxx-order-labels"
import type { MaxxOrderDetail, MaxxStaffAction } from "../../../lib/maxx-order-types"
import { MaxxOrderActionModal } from "./action-form"

/**
 * MaxX order detail: the screen the staff action routes were written for.
 *
 * The list page only reads `GET /admin/maxx/orders`, so before this page existed
 * there was no way to open an order: payment verification, packing, dispatch and
 * cancellation were API-only. Every button here posts to
 * `/admin/maxx/orders/:id/*` and is enabled or disabled from `allowed_actions`,
 * which the backend derives from the same guards those routes enforce.
 *
 * No `config` export on purpose: the page is reached by clicking a row, and a
 * config would add a second "MaxX Orders" entry to the sidebar.
 */

/** The buttons follow the order's own flow: confirm, pay, prepare, ship. */
const ACTION_ORDER: MaxxStaffAction[] = [
  "confirm_details",
  "verify_payment",
  "submit_payment_proof",
  "stage_preparing",
  "stage_packed",
  "dispatch",
  "update_delivery",
  "resolve_refund",
  "cancel",
]

function ActionList({
  order,
  onPick,
}: {
  order: MaxxOrderDetail
  onPick: (action: MaxxStaffAction) => void
}) {
  return (
    <div className="flex flex-col gap-y-3">
      <Heading level="h2">Actions</Heading>
      {ACTION_ORDER.map((action) => {
        const state = order.allowed_actions[action]
        const hint = state.reason ? (ACTION_BLOCKED_HINTS[state.reason] ?? state.reason) : null

        return (
          <div key={action} className="flex flex-col gap-y-1">
            <Button
              size="small"
              variant={action === "cancel" ? "danger" : "secondary"}
              disabled={!state.allowed}
              onClick={() => onPick(action)}
            >
              {ACTION_LABELS[action]}
            </Button>
            {hint ? (
              <Text size="xsmall" className="text-ui-fg-muted">
                {hint}
              </Text>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

const MaxxOrderDetailPage = () => {
  const { id = "" } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [activeAction, setActiveAction] = useState<MaxxStaffAction | null>(null)

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["maxx-order", id],
    queryFn: () => fetchMaxxOrderDetail(id),
    enabled: Boolean(id),
  })

  const errorCode = error instanceof Error ? error.message : null

  const backButton = (
    <IconButton
      size="small"
      onClick={() => navigate("/maxx-orders")}
      aria-label="Back to MaxX Orders"
    >
      <ArrowLeftMini />
    </IconButton>
  )

  if (isLoading) {
    return (
      <Container className="flex flex-col gap-y-3 p-6">
        <div className="flex items-center gap-x-3">
          {backButton}
          <Heading>MaxX order</Heading>
        </div>
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-6 w-52" />
      </Container>
    )
  }

  if (errorCode || !data) {
    return (
      <Container className="flex flex-col items-start gap-y-4 p-6">
        <div className="flex items-center gap-x-3">
          {backButton}
          <Heading>MaxX order</Heading>
        </div>
        <Alert variant="error">{describeMaxxError(errorCode ?? "MAX_ORDER_REQUEST_FAILED")}</Alert>
        <Button size="small" variant="secondary" onClick={() => void refetch()}>
          Try again
        </Button>
      </Container>
    )
  }

  const { order, timeline, options, payment_methods, payment_methods_error } = data

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="flex flex-col gap-y-3 px-6 py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-x-3">
            {backButton}
            <div className="flex flex-col">
              <Heading>{order.display_id || order.id}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                Placed {formatDateTime(order.created_at)} - {order.item_count} item
                {order.item_count === 1 ? "" : "s"}
              </Text>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="xsmall" color={badgeColorFor(order.order_status)}>
              {labelFor(ORDER_STATUS_LABELS, order.order_status)}
            </Badge>
            <Badge size="xsmall" color={badgeColorFor(order.payment_status)}>
              Payment: {labelFor(PAYMENT_STATUS_LABELS, order.payment_status)}
            </Badge>
            <Badge size="xsmall" color={badgeColorFor(order.delivery_status)}>
              Delivery: {labelFor(DELIVERY_STATUS_LABELS, order.delivery_status)}
            </Badge>
            <Button size="small" variant="secondary" isLoading={isFetching} onClick={() => void refetch()}>
              Refresh
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 px-6 py-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <OrderSummary order={order} />
          </div>
          <ActionList order={order} onPick={setActiveAction} />
        </div>
      </Container>
      <OrderItems order={order} />
      <PaymentSection order={order} paymentMethodsError={payment_methods_error} />
      <DeliverySection
        order={order}
        preference={labelFor(DELIVERY_PREFERENCE_LABELS, order.delivery_preference)}
      />
      <TimelineSection timeline={timeline} />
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
