import { Alert, Container, Heading, StatusBadge, Text } from "@medusajs/ui"
import type { ReactNode } from "react"
import {
  DELIVERY_PREFERENCE_LABELS,
  DELIVERY_STATUS_LABELS,
  PAYMENT_DECISION_LABELS,
  PAYMENT_STATUS_LABELS,
  REFUND_DECISION_LABELS,
  badgeColorFor,
  describeMaxxError,
  formatAmount,
  formatDateTime,
  labelFor,
  textValue,
  timelineLabel,
} from "../lib/maxx-order-labels"
import type {
  MaxxOrderDetail,
  MaxxOrderItem,
  MaxxOrderTimelineEntry,
  MaxxPaymentMethod,
} from "../lib/maxx-order-types"

/**
 * Read-only blocks of the MaxX order detail screen.
 *
 * The markup is the built-in order page's: one `Container` per subject, a
 * `divide-y divide-dashed` list of `label / value` rows, and `StatusBadge` for
 * every status. A MaxX order therefore reads like a Medusa order instead of a
 * form, and nothing here duplicates the dashboard's own components.
 *
 * They live outside `routes/maxx-orders/[id]/page.tsx` so that page stays about
 * data and actions, and so a future packing-slip or after-sales screen can reuse
 * the same rows.
 */

function OrderCard({ children }: { children: ReactNode }) {
  return <Container className="divide-y divide-dashed p-0">{children}</Container>
}

function CardHeader({ title, badge }: { title: string; badge?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-6 py-4">
      <Heading level="h2">{title}</Heading>
      {badge ?? null}
    </div>
  )
}

/** Label on the left, value on the right: the row the order pages are built on. */
function Row({ label, value, detail }: { label: string; value: string; detail?: string | null }) {
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">
        {label}
      </Text>
      <div className="flex min-w-0 flex-col">
        <Text size="small" leading="compact" className="text-ui-fg-base break-words">
          {value || "—"}
        </Text>
        {detail ? (
          <Text size="small" leading="compact" className="break-words">
            {detail}
          </Text>
        ) : null}
      </div>
    </div>
  )
}

function LinkRow({ label, href, linkText }: { label: string; href: string; linkText: string }) {
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 px-6 py-4 text-ui-fg-subtle">
      <Text size="small" leading="compact" weight="plus">
        {label}
      </Text>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        className="text-ui-fg-interactive txt-compact-small-plus break-all hover:underline"
      >
        {linkText}
      </a>
    </div>
  )
}

function EmptyRow({ children }: { children: string }) {
  return (
    <div className="px-6 py-4">
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {children}
      </Text>
    </div>
  )
}

/** The pill the order page shows next to a section title. */
export function MaxxStatusBadge({ status, labels }: { status: string; labels: Record<string, string> }) {
  return (
    <StatusBadge color={badgeColorFor(status)} className="text-nowrap">
      {labelFor(labels, status)}
    </StatusBadge>
  )
}

function Thumbnail({ src }: { src: string | null }) {
  return (
    <div className="bg-ui-bg-subtle border-ui-border-base flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded border">
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : null}
    </div>
  )
}

function ItemRow({ item }: { item: MaxxOrderItem }) {
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 px-6 py-4 text-ui-fg-subtle">
      <div className="flex items-start gap-x-4">
        <Thumbnail src={item.thumbnail} />
        <div className="min-w-0">
          <Text size="small" leading="compact" className="text-ui-fg-base break-words">
            {item.title || "Item"}
          </Text>
          {item.variant_title ? (
            <Text size="small" leading="compact" className="break-words">
              {item.variant_title}
            </Text>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-3 items-center gap-x-4">
        <div className="flex items-center justify-end">
          <Text size="small" leading="compact">
            {formatAmount(item.unit_price_mmk)}
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <Text size="small" leading="compact">
            <span className="tabular-nums">{item.quantity}</span>x
          </Text>
        </div>
        <div className="flex items-center justify-end">
          <Text size="small" leading="compact" className="text-ui-fg-base">
            {formatAmount(item.line_total_mmk)}
          </Text>
        </div>
      </div>
    </div>
  )
}

function CostRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <Text size="small" leading="compact">
        {label}
      </Text>
      <Text size="small" leading="compact">
        {value}
      </Text>
    </div>
  )
}

export function OrderSummarySection({ order }: { order: MaxxOrderDetail }) {
  const discountLabel = order.voucher_code ? `Discount (${order.voucher_code})` : "Discount"

  return (
    <OrderCard>
      <CardHeader
        title="Summary"
        badge={
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {order.item_count} item{order.item_count === 1 ? "" : "s"}
          </Text>
        }
      />
      {order.items.map((item, index) => (
        <ItemRow key={`${item.variant_id ?? item.title}-${index}`} item={item} />
      ))}
      {order.items.length === 0 ? <EmptyRow>This order has no items.</EmptyRow> : null}
      <div className="flex flex-col gap-y-2 px-6 py-4 text-ui-fg-subtle">
        <CostRow label="Subtotal" value={`${formatAmount(order.subtotal_mmk)} MMK`} />
        {order.discount_mmk ? (
          <CostRow label={discountLabel} value={`-${formatAmount(order.discount_mmk)} MMK`} />
        ) : null}
        {order.delivery_fee_mmk ? (
          <CostRow label="Delivery" value={`${formatAmount(order.delivery_fee_mmk)} MMK`} />
        ) : null}
      </div>
      <div className="text-ui-fg-base flex items-center justify-between px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          Total
        </Text>
        <Text size="small" leading="compact" weight="plus">
          {formatAmount(order.total_mmk)} MMK
        </Text>
      </div>
      {order.cancelled_reason ? <EmptyRow>{`Cancellation reason: ${order.cancelled_reason}`}</EmptyRow> : null}
    </OrderCard>
  )
}


export function PaymentSection({
  order,
  paymentMethods,
  paymentMethodsError,
}: {
  order: MaxxOrderDetail
  paymentMethods: MaxxPaymentMethod[]
  paymentMethodsError: string | null
}) {
  const verification = order.payment_verification
  const methodId = textValue(verification?.payment_method_id)
  const methodLabel = methodId
    ? (paymentMethods.find((method) => method.id === methodId)?.label ?? methodId)
    : ""
  const receivedAmount = verification ? Number(verification.received_amount_mmk) : Number.NaN
  const decision = textValue(verification?.decision)
  const refundAmount = verification ? Number(verification.refund_requested_amount_mmk) : Number.NaN
  const refundDecision = textValue(verification?.refund_decision)
  const refundReference = textValue(verification?.refund_reference)

  return (
    <OrderCard>
      <CardHeader
        title="Payment"
        badge={<MaxxStatusBadge status={order.payment_status} labels={PAYMENT_STATUS_LABELS} />}
      />
      {paymentMethodsError ? (
        <div className="px-6 py-4">
          <Alert variant="warning">{describeMaxxError(paymentMethodsError)}</Alert>
        </div>
      ) : null}
      <Row label="Expected" value={`${formatAmount(order.total_mmk)} MMK`} />
      {verification ? (
        <>
          <Row
            label="Received"
            value={Number.isFinite(receivedAmount) ? `${formatAmount(receivedAmount)} MMK` : "—"}
            detail={formatDateTime(textValue(verification.verified_at) || null)}
          />
          <Row
            label="Method"
            value={methodLabel}
            detail={
              textValue(verification.transaction_reference)
                ? `Ref ${textValue(verification.transaction_reference)}`
                : null
            }
          />
          <Row
            label="Decision"
            value={labelFor(PAYMENT_DECISION_LABELS, decision)}
            detail={textValue(verification.verification_note) || null}
          />
        </>
      ) : (
        <EmptyRow>No payment recorded yet.</EmptyRow>
      )}
      {refundDecision || Number.isFinite(refundAmount) ? (
        <Row
          label="Refund"
          value={Number.isFinite(refundAmount) ? `${formatAmount(refundAmount)} MMK` : "—"}
          detail={
            [labelFor(REFUND_DECISION_LABELS, refundDecision), refundReference]
              .filter(Boolean)
              .join(" · ") || null
          }
        />
      ) : null}
    </OrderCard>
  )
}

export function FulfillmentSection({ order }: { order: MaxxOrderDetail }) {
  const dispatch = order.dispatch_details
  const tracking = order.delivery_tracking
  const carrier = dispatch
    ? textValue(dispatch.transport_company) ||
      textValue(dispatch.transport_company_id) ||
      textValue(dispatch.courier_or_rider_name) ||
      textValue(dispatch.bus_gate) ||
      textValue(dispatch.bus_gate_name)
    : ""
  const waybill = dispatch
    ? textValue(dispatch.waybill_number) ||
      textValue(dispatch.consignment_reference) ||
      textValue(dispatch.tracking_reference)
    : ""
  const receiptUrl = dispatch ? textValue(dispatch.consignment_receipt_image_url) : ""
  const dispatchedAt = dispatch ? textValue(dispatch.dispatched_at) : ""
  const lastStatus = tracking ? textValue(tracking.delivery_status) : ""
  const lastUpdate = tracking ? textValue(tracking.updated_at) : ""

  return (
    <OrderCard>
      <CardHeader
        title="Fulfillment"
        badge={<MaxxStatusBadge status={order.delivery_status} labels={DELIVERY_STATUS_LABELS} />}
      />
      <Row
        label="Delivery"
        value={labelFor(DELIVERY_PREFERENCE_LABELS, order.delivery_preference)}
        detail={[order.township, order.region].filter(Boolean).join(", ") || null}
      />
      {dispatch ? (
        <>
          <Row
            label="Dispatched with"
            value={carrier}
            detail={dispatchedAt ? formatDateTime(dispatchedAt) : null}
          />
          <Row label="Waybill" value={waybill} />
          {receiptUrl ? <LinkRow label="Receipt" href={receiptUrl} linkText="Open receipt" /> : null}
        </>
      ) : (
        <EmptyRow>Not dispatched yet.</EmptyRow>
      )}
      {lastStatus ? (
        <Row
          label="Last update"
          value={labelFor(DELIVERY_STATUS_LABELS, lastStatus)}
          detail={lastUpdate ? formatDateTime(lastUpdate) : null}
        />
      ) : null}
      {!dispatch && order.reservation_expires_at ? (
        <Row label="Stock held until" value={formatDateTime(order.reservation_expires_at)} />
      ) : null}
    </OrderCard>
  )
}


export function CustomerSection({ order }: { order: MaxxOrderDetail }) {
  const details = order.delivery_details
  const receiver = textValue(details?.receiver_name)
  const receiverPhone = textValue(details?.receiver_phone)

  return (
    <OrderCard>
      <CardHeader title="Customer" />
      <Row label="Name" value={order.customer_name} detail={order.phone_number || null} />
      {receiver && receiver !== order.customer_name ? (
        <Row label="Receiver" value={receiver} detail={receiverPhone || null} />
      ) : null}
      {order.customer_id ? <Row label="Customer ID" value={order.customer_id} /> : null}
    </OrderCard>
  )
}

export function DeliveryAddressSection({ order }: { order: MaxxOrderDetail }) {
  const details = order.delivery_details
  const street = textValue(details?.street) || textValue(details?.address_line)
  const ward = textValue(details?.ward) || textValue(details?.quarter)
  const busGate = textValue(details?.bus_gate_name)
  const gateBranch = textValue(details?.gate_branch)
  const transport = textValue(details?.transport_company_id) || textValue(details?.transport_company)

  return (
    <OrderCard>
      <CardHeader
        title="Delivery address"
        badge={
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {labelFor(DELIVERY_PREFERENCE_LABELS, order.delivery_preference)}
          </Text>
        }
      />
      <Row label="Township" value={order.township} detail={order.region || null} />
      {street ? <Row label="Street" value={street} detail={ward || null} /> : null}
      {!street && ward ? <Row label="Ward" value={ward} /> : null}
      {busGate ? <Row label="Bus gate" value={busGate} detail={gateBranch || null} /> : null}
      {transport ? <Row label="Transport" value={transport} /> : null}
      {!street && !busGate ? <EmptyRow>The street and ward are collected on Viber.</EmptyRow> : null}
    </OrderCard>
  )
}


function ProofRow({ entry }: { entry: unknown }) {
  const record = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {}
  const media = Array.isArray(record.media)
    ? record.media.filter((url): url is string => typeof url === "string")
    : []
  const claimed = Number(record.claimed_amount_mmk) || 0
  const submittedAt = textValue(record.submitted_at)
  const note = textValue(record.payer_note)

  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      <div className="flex items-center justify-between gap-x-4">
        <Text size="small" leading="compact" className="text-ui-fg-base" weight="plus">
          {formatAmount(claimed)} MMK
        </Text>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {formatDateTime(submittedAt || null)}
        </Text>
      </div>
      {note ? (
        <Text size="small" leading="compact" className="break-words">
          {note}
        </Text>
      ) : null}
      {media.length ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {media.map((url, index) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              title={url}
              className="text-ui-fg-interactive txt-compact-small-plus hover:underline"
            >
              Proof {index + 1}
            </a>
          ))}
        </div>
      ) : (
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          No attachment.
        </Text>
      )}
    </div>
  )
}

export function PaymentProofSection({ order }: { order: MaxxOrderDetail }) {
  const entries = Array.isArray(order.payment_evidence) ? order.payment_evidence : []

  return (
    <OrderCard>
      <CardHeader
        title="Payment proof"
        badge={
          entries.length ? (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {entries.length} claim{entries.length === 1 ? "" : "s"}
            </Text>
          ) : null
        }
      />
      {entries.length === 0 ? <EmptyRow>No proof submitted yet.</EmptyRow> : null}
      {entries.map((entry, index) => (
        <ProofRow key={index} entry={entry} />
      ))}
    </OrderCard>
  )
}


export function ActivitySection({ timeline }: { timeline: MaxxOrderTimelineEntry[] }) {
  return (
    <OrderCard>
      <CardHeader
        title="Activity"
        badge={
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {timeline.length} event{timeline.length === 1 ? "" : "s"}
          </Text>
        }
      />
      <div className="flex flex-col px-6 py-4">
        {timeline.length === 0 ? (
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            No activity recorded for this order yet.
          </Text>
        ) : null}
        {timeline.map((entry, index) => (
          <div key={entry.id} className="grid grid-cols-[20px_1fr] items-start gap-2">
            <div className="flex size-full flex-col items-center gap-y-0.5">
              <div className="flex size-5 items-center justify-center">
                <div className="bg-ui-bg-base shadow-borders-base flex size-2.5 items-center justify-center rounded-full">
                  <div className="bg-ui-tag-neutral-icon size-1.5 rounded-full" />
                </div>
              </div>
              {index !== 0 ? <div className="bg-ui-border-base w-px flex-1" /> : null}
            </div>
            <div className={index !== 0 ? "pb-4" : undefined}>
              <div className="flex items-start justify-between gap-x-4">
                <Text size="small" leading="compact" weight="plus">
                  {timelineLabel(entry.action)}
                </Text>
                <Text size="small" leading="compact" className="text-right text-ui-fg-subtle">
                  {formatDateTime(entry.occurred_at)}
                </Text>
              </div>
              {entry.reason ? (
                <Text size="small" leading="compact" className="text-ui-fg-subtle break-words">
                  {entry.reason}
                </Text>
              ) : null}
              {entry.actor_id ? (
                <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                  Staff {entry.actor_id}
                </Text>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </OrderCard>
  )
}

