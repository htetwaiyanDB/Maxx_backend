import { ArrowUpRightOnBox } from "@medusajs/icons"
import {
  Alert,
  Avatar,
  Badge,
  CodeBlock,
  Container,
  Copy,
  Drawer,
  Heading,
  IconButton,
  StatusBadge,
  Text,
  Tooltip,
} from "@medusajs/ui"
import { useState } from "react"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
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
  formatRelativeTime,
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
 * The markup is the dashboard's own order and draft order pages, copied rather
 * than invented: a general card with the number, the region and the action menu;
 * one `Container` per subject holding `label / value` rows split by dashed
 * lines; a primary action in the summary card's footer, which is where the draft
 * order page puts "Convert to order"; a customer card with an avatar and copy
 * buttons; an activity feed with relative timestamps; and the Metadata and JSON
 * cards that open a drawer with the raw record.
 *
 * A MaxX order therefore reads like a Medusa order instead of a form, and staff
 * do not have to learn a second layout to work on this screen.
 *
 * They live outside `routes/maxx-orders/[id]/page.tsx` so that page stays about
 * data and actions, and so a future packing-slip or after-sales screen can reuse
 * the same rows.
 */

function OrderCard({ children }: { children: ReactNode }) {
  return <Container className="divide-y divide-dashed overflow-hidden p-0">{children}</Container>
}

function CardHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-x-4 px-6 py-4">
      <Heading level="h2">{title}</Heading>
      {right ?? null}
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

/** A value with the clipboard button the customer card puts beside it. */
function CopyValue({ value }: { value: string }) {
  return (
    <div className="grid grid-cols-[1fr_20px] items-start gap-x-2">
      <Text size="small" leading="compact" className="break-all">
        {value}
      </Text>
      <div className="flex justify-end">
        <Copy content={value} className="text-ui-fg-muted" />
      </div>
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

export function OrderSummarySection({
  order,
  footer,
}: {
  order: MaxxOrderDetail
  footer?: ReactNode
}) {
  const discountLabel = order.voucher_code ? `Discount (${order.voucher_code})` : "Discount"

  return (
    <OrderCard>
      <CardHeader title="Summary" />
      {order.items.map((item, index) => (
        <ItemRow key={`${item.variant_id ?? item.title}-${index}`} item={item} />
      ))}
      {order.items.length === 0 ? <EmptyRow>This order has no items.</EmptyRow> : null}
      <div className="flex flex-col gap-y-2 px-6 py-4 text-ui-fg-subtle">
        <CostRow
          label={`${order.item_count} item${order.item_count === 1 ? "" : "s"}`}
          value={`${formatAmount(order.subtotal_mmk)} MMK`}
        />
        <CostRow label="Shipping" value={`${formatAmount(order.delivery_fee_mmk)} MMK`} />
        {order.discount_mmk ? (
          <CostRow label={discountLabel} value={`-${formatAmount(order.discount_mmk)} MMK`} />
        ) : null}
      </div>
      <div className="text-ui-fg-base flex items-center justify-between gap-x-4 px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          Total
        </Text>
        <Text size="small" leading="compact" weight="plus" className="text-right">
          {formatAmount(order.total_mmk)} MMK
        </Text>
      </div>
      {order.cancelled_reason ? <EmptyRow>{`Cancellation reason: ${order.cancelled_reason}`}</EmptyRow> : null}
      {footer ? (
        // The draft order page's "Convert to order" footer: one primary action
        // for the next step of the flow, with the rest of the actions in the
        // header menu.
        <div className="bg-ui-bg-component flex items-center justify-end gap-x-2 px-6 py-4">{footer}</div>
      ) : null}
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
        right={<MaxxStatusBadge status={order.payment_status} labels={PAYMENT_STATUS_LABELS} />}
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
        right={<MaxxStatusBadge status={order.delivery_status} labels={DELIVERY_STATUS_LABELS} />}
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


/** The shipping address, line by line, as the customer card prints it. */
function shippingAddressLines(order: MaxxOrderDetail) {
  const details = order.delivery_details
  const receiver = textValue(details?.receiver_name)
  const street = textValue(details?.street) || textValue(details?.address_line)
  const ward = textValue(details?.ward) || textValue(details?.quarter)
  const town = [order.township, order.region].filter(Boolean).join(", ")
  const busGate = textValue(details?.bus_gate_name)
  const gateBranch = textValue(details?.gate_branch)
  const transport = textValue(details?.transport_company_id) || textValue(details?.transport_company)

  return [receiver, street, ward, town, busGate, gateBranch, transport].filter(Boolean)
}

/**
 * The draft order page's customer card: who the order belongs to, how to reach
 * them, and where it goes. The address lives here rather than in a card of its
 * own so the sidebar reads the same as the built-in order and draft order pages.
 */
export function CustomerSection({ order }: { order: MaxxOrderDetail }) {
  const receiverPhone = textValue(order.delivery_details?.receiver_phone)
  const lines = shippingAddressLines(order)
  const name = order.customer_name || order.phone_number
  const fallback = (name || "?").charAt(0).toUpperCase()

  const identity = (
    <div className="flex items-center gap-x-2">
      <Avatar size="2xsmall" fallback={fallback} />
      <div className="flex flex-1 overflow-hidden">
        <Text
          size="small"
          leading="compact"
          className="text-ui-fg-subtle hover:text-ui-fg-base transition-fg truncate"
        >
          {name}
        </Text>
      </div>
    </div>
  )

  return (
    <OrderCard>
      <CardHeader title="Customer" />
      <div className="text-ui-fg-subtle grid grid-cols-2 items-center gap-x-4 px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          ID
        </Text>
        {order.customer_id ? (
          <Link
            to={`/customers/${order.customer_id}`}
            className="focus:shadow-borders-focus rounded-[4px] outline-hidden transition-shadow"
          >
            {identity}
          </Link>
        ) : (
          identity
        )}
      </div>
      <div className="text-ui-fg-subtle grid grid-cols-2 items-start gap-x-4 px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          Contact
        </Text>
        <div className="flex flex-col gap-y-2">
          <CopyValue value={order.phone_number} />
          {receiverPhone && receiverPhone !== order.phone_number ? (
            <CopyValue value={receiverPhone} />
          ) : null}
        </div>
      </div>
      <div className="text-ui-fg-subtle grid grid-cols-2 items-start gap-x-4 px-6 py-4">
        <Text size="small" leading="compact" weight="plus">
          Shipping address
        </Text>
        <div className="grid grid-cols-[1fr_20px] items-start gap-x-2">
          <Text size="small" leading="compact">
            {lines.length
              ? lines.map((line, index) => (
                  <span key={`${line}-${index}`} className="break-words">
                    {line}
                    <br />
                  </span>
                ))
              : "Not collected yet: staff take the street and ward on Viber."}
          </Text>
          {lines.length ? (
            <div className="flex justify-end">
              <Copy content={lines.join("\n")} className="text-ui-fg-muted" />
            </div>
          ) : null}
        </div>
      </div>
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
        right={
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


/** How many entries the activity card shows before it collapses the middle. */
const VISIBLE_ACTIVITY = 3

/** One dotted timeline entry, as the dashboard's order timeline draws it. */
function ActivityItem({ entry, isFirst }: { entry: MaxxOrderTimelineEntry; isFirst: boolean }) {
  return (
    <div className="grid w-full grid-cols-[20px_1fr] items-start gap-x-2">
      <div className="flex h-full flex-col items-center gap-0.5">
        <div className="flex size-5 items-center justify-center">
          <div className="shadow-borders-base flex size-2.5 items-center justify-center rounded-full">
            <div className="bg-ui-tag-neutral-icon size-1.5 rounded-full" />
          </div>
        </div>
        {!isFirst ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="bg-ui-border-base h-full w-px" />
          </div>
        ) : null}
      </div>
      <div className={isFirst ? "flex flex-col" : "flex flex-col pb-4"}>
        <div className="flex items-center justify-between gap-x-2">
          <Text size="small" weight="plus" leading="compact">
            {timelineLabel(entry.action)}
          </Text>
          <Tooltip content={formatDateTime(entry.occurred_at)}>
            <Text size="small" leading="compact" className="cursor-default text-ui-fg-subtle">
              {formatRelativeTime(entry.occurred_at)}
            </Text>
          </Tooltip>
        </div>
        {entry.reason ? (
          <Text size="small" leading="compact" className="text-ui-fg-subtle break-words">
            {entry.reason}
          </Text>
        ) : null}
        {entry.actor_id ? (
          <div className="text-ui-fg-muted flex items-center gap-x-1.5 pt-2">
            <Text size="small">By</Text>
            <Avatar size="2xsmall" fallback={entry.actor_id.slice(0, 1).toUpperCase()} />
            <Text size="small">Staff {entry.actor_id}</Text>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/**
 * The order's history, newest first, timed the way the dashboard times its own
 * timeline: "3 minutes ago", with the exact timestamp on hover.
 *
 * Past three entries the middle collapses behind a "Show N more" trigger, so a
 * long-lived order does not push the customer card off the screen.
 */
export function ActivitySection({ timeline }: { timeline: MaxxOrderTimelineEntry[] }) {
  const [expanded, setExpanded] = useState(false)
  const collapsible = timeline.length > VISIBLE_ACTIVITY
  const head = collapsible ? timeline.slice(0, VISIBLE_ACTIVITY - 1) : timeline
  const middle = collapsible ? timeline.slice(VISIBLE_ACTIVITY - 1, -1) : []
  const tail = collapsible ? timeline.slice(-1) : []

  return (
    <OrderCard>
      <CardHeader title="Activity" />
      <div className="flex flex-col gap-y-0.5 px-6 py-4">
        {timeline.length === 0 ? (
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            No activity recorded for this order yet.
          </Text>
        ) : null}
        {head.map((entry) => (
          <ActivityItem key={entry.id} entry={entry} isFirst={false} />
        ))}
        {collapsible && !expanded ? (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="grid grid-cols-[20px_1fr] items-start gap-x-2 text-left"
          >
            <div className="flex size-full flex-col items-center">
              <div className="border-ui-border-strong w-px flex-1 bg-[linear-gradient(var(--border-strong)_33%,rgba(255,255,255,0)_0%)] bg-[length:1px_3px] bg-clip-content bg-right bg-repeat-y" />
            </div>
            <Text
              size="small"
              leading="compact"
              weight="plus"
              className="text-ui-fg-muted hover:text-ui-fg-base focus:text-ui-fg-base pb-4 transition-colors"
            >
              {`Show ${middle.length} more ${middle.length === 1 ? "activity" : "activities"}`}
            </Text>
          </button>
        ) : (
          middle.map((entry) => <ActivityItem key={entry.id} entry={entry} isFirst={false} />)
        )}
        {tail.map((entry) => (
          <ActivityItem key={entry.id} entry={entry} isFirst />
        ))}
      </div>
    </OrderCard>
  )
}

/**
 * The Metadata and JSON cards: a title, how many keys the record holds, and an
 * icon that opens the whole object in a drawer.
 *
 * The built-in pages use one for `metadata` and one for the record itself, and
 * so does this screen: staff supporting an order by phone need the raw
 * `dispatch_details`, `payment_verification` and audit payloads, which the
 * formatted rows deliberately do not print.
 */
export function JsonCard({ title, data }: { title: string; data: Record<string, unknown> }) {
  const numberOfKeys = Object.keys(data).length
  const code = JSON.stringify(data, null, 2)

  return (
    <Container className="flex items-center justify-between">
      <div className="flex items-center gap-x-3">
        <Heading level="h2">{title}</Heading>
        <Badge size="2xsmall" rounded="full">
          {`${numberOfKeys} key${numberOfKeys === 1 ? "" : "s"}`}
        </Badge>
      </div>
      <Drawer>
        <Drawer.Trigger asChild>
          <IconButton size="small" variant="transparent" className="text-ui-fg-muted hover:text-ui-fg-subtle">
            <ArrowUpRightOnBox />
          </IconButton>
        </Drawer.Trigger>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>{title}</Drawer.Title>
            <Drawer.Description className="sr-only">
              The raw JSON of this order, for support.
            </Drawer.Description>
          </Drawer.Header>
          <Drawer.Body className="overflow-auto p-0">
            <CodeBlock
              snippets={[{ label: "JSON", language: "json", code, hideLineNumbers: true }]}
              className="h-full rounded-none border-x-0 border-b-0 shadow-none"
            />
          </Drawer.Body>
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

