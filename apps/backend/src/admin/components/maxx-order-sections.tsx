import { Alert, Badge, Container, Heading, Table, Text } from "@medusajs/ui"
import {
  DELIVERY_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  badgeColorFor,
  describeMaxxError,
  formatAmount,
  formatDateTime,
  labelFor,
  textValue,
  timelineLabel,
} from "../lib/maxx-order-labels"
import type { MaxxOrderDetail, MaxxOrderTimelineEntry } from "../lib/maxx-order-types"

/**
 * Read-only blocks of the MaxX order detail screen.
 *
 * They live outside the page so `routes/maxx-orders/[id]/page.tsx` stays about
 * data and actions, and so the same row rendering can be reused by a future
 * packing-slip or after-sales screen.
 */

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-y-1">
      <Text size="xsmall" className="text-ui-fg-muted uppercase">
        {label}
      </Text>
      <div className="text-ui-fg-base">{children}</div>
    </div>
  )
}

function detailText(record: Record<string, unknown> | null, key: string) {
  return textValue(record?.[key])
}

export function OrderSummary({ order }: { order: MaxxOrderDetail }) {
  const details = order.delivery_details
  const verification = order.payment_verification

  return (
    <div className="flex flex-col gap-y-5">
      <Heading level="h2">Summary</Heading>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <SummaryRow label="Customer">
          <div className="flex flex-col">
            <Text size="small" weight="plus">
              {order.customer_name || "-"}
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {order.phone_number}
            </Text>
          </div>
        </SummaryRow>

        <SummaryRow label="Deliver to">
          <div className="flex flex-col">
            <Text size="small">
              {[order.township, order.region].filter(Boolean).join(", ") || "-"}
            </Text>
            {detailText(details, "street") ? (
              <Text size="small" className="text-ui-fg-subtle">
                {detailText(details, "street")}
                {detailText(details, "ward") ? `, ${detailText(details, "ward")}` : ""}
              </Text>
            ) : null}
            {detailText(details, "bus_gate_name") ? (
              <Text size="small" className="text-ui-fg-subtle">
                {detailText(details, "bus_gate_name")}
                {detailText(details, "gate_branch") ? ` (${detailText(details, "gate_branch")})` : ""}
              </Text>
            ) : null}
          </div>
        </SummaryRow>

        <SummaryRow label="Receiver">
          <div className="flex flex-col">
            <Text size="small">{detailText(details, "receiver_name") || order.customer_name || "-"}</Text>
            {detailText(details, "receiver_phone") ? (
              <Text size="small" className="text-ui-fg-subtle">
                {detailText(details, "receiver_phone")}
              </Text>
            ) : null}
          </div>
        </SummaryRow>

        <SummaryRow label="Payment">
          <div className="flex flex-col gap-y-1">
            <Badge size="xsmall" color={badgeColorFor(order.payment_status)}>
              {labelFor(PAYMENT_STATUS_LABELS, order.payment_status)}
            </Badge>
            {verification ? (
              <Text size="small" className="text-ui-fg-subtle">
                Verified {formatDateTime(textValue(verification.verified_at) || null)}
              </Text>
            ) : null}
          </div>
        </SummaryRow>

        <SummaryRow label="Totals">
          <div className="flex flex-col gap-y-1">
            <Text size="small">Subtotal {formatAmount(order.subtotal_mmk)} MMK</Text>
            {order.discount_mmk ? (
              <Text size="small" className="text-ui-fg-subtle">
                Discount -{formatAmount(order.discount_mmk)} MMK
                {order.voucher_code ? ` (${order.voucher_code})` : ""}
              </Text>
            ) : null}
            {order.delivery_fee_mmk ? (
              <Text size="small" className="text-ui-fg-subtle">
                Delivery {formatAmount(order.delivery_fee_mmk)} MMK
              </Text>
            ) : null}
            <Text size="small" weight="plus">
              Total {formatAmount(order.total_mmk)} MMK
            </Text>
          </div>
        </SummaryRow>

        <SummaryRow label="Dates">
          <div className="flex flex-col gap-y-1">
            <Text size="small">Placed {formatDateTime(order.created_at)}</Text>
            {order.confirmed_at ? (
              <Text size="small" className="text-ui-fg-subtle">
                Confirmed {formatDateTime(order.confirmed_at)}
              </Text>
            ) : null}
            {order.reservation_expires_at ? (
              <Text size="small" className="text-ui-fg-subtle">
                Stock held until {formatDateTime(order.reservation_expires_at)}
              </Text>
            ) : null}
          </div>
        </SummaryRow>
      </div>
      {order.cancelled_reason ? (
        <Text size="small" className="text-ui-fg-subtle">
          Cancellation reason: {order.cancelled_reason}
        </Text>
      ) : null}
    </div>
  )
}

export function OrderItems({ order }: { order: MaxxOrderDetail }) {
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Items</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {order.item_count} item{order.item_count === 1 ? "" : "s"}
        </Text>
      </div>
      <Table>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell>Item</Table.HeaderCell>
            <Table.HeaderCell className="text-right">Qty</Table.HeaderCell>
            <Table.HeaderCell className="text-right">Unit price</Table.HeaderCell>
            <Table.HeaderCell className="text-right">Line total</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {order.items.map((item, index) => (
            <Table.Row key={`${item.variant_id ?? item.title}-${index}`}>
              <Table.Cell>
                <div className="flex flex-col">
                  <Text size="small" weight="plus">
                    {item.title || "-"}
                  </Text>
                  {item.variant_title ? (
                    <Text size="small" className="text-ui-fg-subtle">
                      {item.variant_title}
                    </Text>
                  ) : null}
                </div>
              </Table.Cell>
              <Table.Cell className="text-right">
                <Text size="small">{item.quantity}</Text>
              </Table.Cell>
              <Table.Cell className="text-right">
                <Text size="small">{formatAmount(item.unit_price_mmk)}</Text>
              </Table.Cell>
              <Table.Cell className="text-right">
                <Text size="small" weight="plus">
                  {formatAmount(item.line_total_mmk)}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
      {order.items.length === 0 ? (
        <div className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            This order has no item snapshot.
          </Text>
        </div>
      ) : null}
    </Container>
  )
}

function JsonBlock({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        Not set.
      </Text>
    )
  }

  return (
    <pre className="bg-ui-bg-subtle text-ui-fg-subtle overflow-x-auto rounded-md p-3 text-xs">
      {JSON.stringify(value, null, 2)}
    </pre>
  )
}

function PaymentEvidence({ value }: { value: unknown }) {
  const entries = Array.isArray(value) ? value : []
  if (!entries.length) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        No proof submitted yet.
      </Text>
    )
  }

  return (
    <div className="flex flex-col gap-y-2">
      {entries.map((entry, index) => {
        const record = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {}
        const media = Array.isArray(record.media)
          ? record.media.filter((url): url is string => typeof url === "string")
          : []

        return (
          <div key={index} className="border-ui-border-base flex flex-col gap-y-1 rounded-md border p-3">
            <Text size="small" weight="plus">
              Claimed {formatAmount(Number(record.claimed_amount_mmk) || 0)} MMK
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {formatDateTime(textValue(record.submitted_at) || null)}
            </Text>
            {textValue(record.payer_note) ? <Text size="small">{textValue(record.payer_note)}</Text> : null}
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {media.map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ui-fg-interactive text-xs underline"
                >
                  {url}
                </a>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}


export function PaymentSection({
  order,
  paymentMethodsError,
}: {
  order: MaxxOrderDetail
  paymentMethodsError: string | null
}) {
  const verification = order.payment_verification
  const refundAmount = verification ? Number(verification.refund_requested_amount_mmk) : NaN
  const refundDecision = textValue(verification?.refund_decision)

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Payment</Heading>
        <Badge size="xsmall" color={badgeColorFor(order.payment_status)}>
          {labelFor(PAYMENT_STATUS_LABELS, order.payment_status)}
        </Badge>
      </div>
      <div className="flex flex-col gap-y-4 px-6 py-4">
        {paymentMethodsError ? (
          <Alert variant="warning">{describeMaxxError(paymentMethodsError)}</Alert>
        ) : null}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <SummaryRow label="Last verification">
            {verification ? (
              <div className="flex flex-col gap-y-1">
                <Text size="small">{textValue(verification.decision) || "-"}</Text>
                <Text size="small" className="text-ui-fg-subtle">
                  Received {formatAmount(Number(verification.received_amount_mmk) || 0)} MMK
                </Text>
                {textValue(verification.payment_method_id) ? (
                  <Text size="small" className="text-ui-fg-subtle">
                    Method {textValue(verification.payment_method_id)}
                  </Text>
                ) : null}
                {textValue(verification.transaction_reference) ? (
                  <Text size="small" className="text-ui-fg-subtle">
                    Ref {textValue(verification.transaction_reference)}
                  </Text>
                ) : null}
                {textValue(verification.verification_note) ? (
                  <Text size="small">{textValue(verification.verification_note)}</Text>
                ) : null}
                <Text size="xsmall" className="text-ui-fg-muted">
                  {formatDateTime(textValue(verification.verified_at) || null)}
                </Text>
              </div>
            ) : (
              <Text size="small" className="text-ui-fg-subtle">
                No decision recorded yet.
              </Text>
            )}
          </SummaryRow>

          <SummaryRow label="Refund">
            {refundDecision || Number.isFinite(refundAmount) ? (
              <div className="flex flex-col gap-y-1">
                {Number.isFinite(refundAmount) ? (
                  <Text size="small">Requested {formatAmount(refundAmount)} MMK</Text>
                ) : null}
                {refundDecision ? <Text size="small">{refundDecision}</Text> : null}
                {textValue(verification?.refund_method) ? (
                  <Text size="small" className="text-ui-fg-subtle">
                    Method {textValue(verification?.refund_method)}
                  </Text>
                ) : null}
                {textValue(verification?.refund_reference) ? (
                  <Text size="small" className="text-ui-fg-subtle">
                    Ref {textValue(verification?.refund_reference)}
                  </Text>
                ) : null}
                {textValue(verification?.refunded_at) ? (
                  <Text size="xsmall" className="text-ui-fg-muted">
                    {formatDateTime(textValue(verification?.refunded_at))}
                  </Text>
                ) : null}
              </div>
            ) : (
              <Text size="small" className="text-ui-fg-subtle">
                No refund requested.
              </Text>
            )}
          </SummaryRow>
        </div>
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Proof
          </Text>
          <PaymentEvidence value={order.payment_evidence} />
        </div>
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Instructions sent to the customer
          </Text>
          <JsonBlock value={order.payment_instructions} />
        </div>
      </div>
    </Container>
  )
}


export function DeliverySection({
  order,
  preference,
}: {
  order: MaxxOrderDetail
  preference: string
}) {
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Delivery</Heading>
        <div className="flex items-center gap-x-2">
          <Text size="small" className="text-ui-fg-subtle">
            {preference}
          </Text>
          <Badge size="xsmall" color={badgeColorFor(order.delivery_status)}>
            {labelFor(DELIVERY_STATUS_LABELS, order.delivery_status)}
          </Badge>
        </div>
      </div>
      <div className="flex flex-col gap-y-4 px-6 py-4">
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Delivery details
          </Text>
          <JsonBlock value={order.delivery_details} />
        </div>
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Dispatch
          </Text>
          {order.dispatch_details ? (
            <JsonBlock value={order.dispatch_details} />
          ) : (
            <Text size="small" className="text-ui-fg-subtle">
              Not dispatched yet.
            </Text>
          )}
        </div>
        <div className="flex flex-col gap-y-2">
          <Text size="small" weight="plus">
            Tracking
          </Text>
          {order.delivery_tracking ? (
            <JsonBlock value={order.delivery_tracking} />
          ) : (
            <Text size="small" className="text-ui-fg-subtle">
              No tracking update recorded.
            </Text>
          )}
        </div>
      </div>
    </Container>
  )
}

/** `{ payment_status: "paid", payment_verification: {...} }` in one readable line. */
function changeSummary(changes: Record<string, unknown> | null) {
  if (!changes) return ""

  const parts = Object.entries(changes).map(([key, value]) => {
    if (value === null || value === undefined) return `${key}=null`
    if (typeof value === "object") return `${key}=...`
    return `${key}=${String(value)}`
  })

  const summary = parts.join(", ")
  return summary.length > 140 ? `${summary.slice(0, 140)}...` : summary
}

export function TimelineSection({ timeline }: { timeline: MaxxOrderTimelineEntry[] }) {
  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Activity</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          {timeline.length} event{timeline.length === 1 ? "" : "s"}
        </Text>
      </div>
      <div className="flex flex-col divide-y">
        {timeline.map((entry) => (
          <div key={entry.id} className="flex flex-col gap-y-1 px-6 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <Text size="small" weight="plus">
                {timelineLabel(entry.action)}
              </Text>
              <Text size="xsmall" className="text-ui-fg-subtle">
                {formatDateTime(entry.occurred_at)}
              </Text>
            </div>
            {entry.reason ? (
              <Text size="small" className="text-ui-fg-subtle">
                Reason: {entry.reason}
              </Text>
            ) : null}
            {changeSummary(entry.changes) ? (
              <Text size="xsmall" className="text-ui-fg-muted">
                {changeSummary(entry.changes)}
              </Text>
            ) : null}
            {entry.actor_id ? (
              <Text size="xsmall" className="text-ui-fg-muted">
                Staff {entry.actor_id}
              </Text>
            ) : null}
          </div>
        ))}
        {timeline.length === 0 ? (
          <div className="px-6 py-4">
            <Text size="small" className="text-ui-fg-subtle">
              No activity recorded for this order yet.
            </Text>
          </div>
        ) : null}
      </div>
    </Container>
  )
}

