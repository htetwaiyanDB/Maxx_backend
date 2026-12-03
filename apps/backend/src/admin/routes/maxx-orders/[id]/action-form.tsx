import {
  Alert,
  Button,
  Checkbox,
  FocusModal,
  Heading,
  Input,
  IconButton,
  Label,
  Select,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui"
import { XMark } from "@medusajs/icons"
import { useState } from "react"
import { postMaxxOrderAction } from "../../../lib/maxx-order-api"
import {
  ACTION_LABELS,
  CANCEL_REASON_LABELS,
  DELIVERY_PREFERENCE_LABELS,
  DELIVERY_STATUS_LABELS,
  PAYMENT_DECISION_LABELS,
  REFUND_DECISION_LABELS,
  describeMaxxError,
  formatAmount,
  labelFor,
  textValue,
} from "../../../lib/maxx-order-labels"
import type {
  MaxxOrderDetail,
  MaxxPaymentMethod,
  MaxxStaffAction,
  MaxxStaffOptions,
} from "../../../lib/maxx-order-types"

/**
 * The one form behind every staff action on an order.
 *
 * Each action route takes a different body (`confirm-details` wants the delivery
 * details, `verify-payment` the amount and the method, ...), so the fields are
 * described per action instead of duplicating nine modals. The bodies below are
 * the exact shapes the routes validate: `src/api/admin/maxx/orders/[id]/*`.
 */

type FieldSpec = {
  name: string
  label: string
  required?: boolean
  placeholder?: string
  hint?: string
  multiline?: boolean
  type?: "text" | "number"
  choices?: { label: string; value: string }[]
}

function optional(value: string | undefined) {
  const trimmed = (value ?? "").trim()
  return trimmed ? trimmed : undefined
}

function splitLines(value: string | undefined) {
  return (value ?? "")
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function isBusGate(order: MaxxOrderDetail) {
  return order.delivery_preference === "bus_gate"
}

/** Prefills from what the order already carries, so staff correct instead of retype. */
export function initialActionFields(
  action: MaxxStaffAction,
  order: MaxxOrderDetail,
  options: MaxxStaffOptions,
  paymentMethods: MaxxPaymentMethod[]
): Record<string, string> {
  const details = order.delivery_details ?? {}
  const dispatch = order.dispatch_details ?? {}
  const verification = order.payment_verification ?? {}

  switch (action) {
    case "confirm_details":
      return {
        street: textValue(details.street),
        ward: textValue(details.ward),
        transport_company_id: textValue(details.transport_company_id),
        bus_gate_name: textValue(details.bus_gate_name),
        gate_branch: textValue(details.gate_branch),
        receiver_name: textValue(details.receiver_name),
        receiver_phone: textValue(details.receiver_phone),
        delivery_fee_mmk: String(order.delivery_fee_mmk),
        agreement_note: "",
        // The route refuses `customer_agreed !== true`, so the staff member ticks
        // this instead of the screen asserting it on their behalf.
        customer_agreed: "",
      }
    case "verify_payment":
      return {
        decision: options.payment_decisions[0] ?? "approve",
        payment_method_id: paymentMethods[0]?.id ?? "",
        received_amount_mmk: String(order.total_mmk),
        transaction_reference: "",
        verification_note: "",
      }
    case "submit_payment_proof":
      return { media: "", claimed_amount_mmk: String(order.total_mmk), payer_note: "" }
    case "dispatch":
      return {
        transport_company_id: textValue(dispatch.transport_company_id) || textValue(details.transport_company_id),
        bus_gate_name: textValue(dispatch.bus_gate_name) || textValue(details.bus_gate_name),
        gate_branch: textValue(dispatch.gate_branch) || textValue(details.gate_branch),
        receiver_name: textValue(dispatch.receiver_name) || textValue(details.receiver_name),
        receiver_phone: textValue(dispatch.receiver_phone) || textValue(details.receiver_phone),
        consignment_reference: textValue(dispatch.consignment_reference),
        consignment_receipt_image_url: textValue(dispatch.consignment_receipt_image_url),
        courier_or_rider_name: textValue(dispatch.courier_or_rider_name),
        tracking_reference: textValue(dispatch.tracking_reference),
      }
    case "update_delivery":
      return { delivery_status: options.delivery_statuses[0] ?? "in_transit", note: "" }
    case "resolve_refund":
      return {
        decision: options.refund_decisions[0] ?? "refunded",
        refund_amount_mmk: String(verification.refund_requested_amount_mmk ?? order.total_mmk),
        refund_method: textValue(verification.refund_method),
        refund_reference: textValue(verification.refund_reference),
        refund_reason: textValue(verification.refund_reason),
      }
    case "cancel":
      return { cancel_reason: options.cancel_reasons[0] ?? "customer_requested" }
    default:
      return {}
  }
}

export function actionFields(
  action: MaxxStaffAction,
  order: MaxxOrderDetail,
  options: MaxxStaffOptions,
  paymentMethods: MaxxPaymentMethod[],
  paymentMethodsError: string | null
): FieldSpec[] {
  const busGate = isBusGate(order)

  switch (action) {
    case "confirm_details":
      return [
        ...(busGate
          ? [
              { name: "transport_company_id", label: "Transport company id", required: true },
              { name: "bus_gate_name", label: "Bus gate", required: true },
              { name: "gate_branch", label: "Gate branch", required: true },
              { name: "receiver_name", label: "Receiver name", required: true },
              { name: "receiver_phone", label: "Receiver phone", required: true },
            ]
          : [
              { name: "street", label: "Street address", required: true },
              { name: "ward", label: "Ward", required: true },
            ]),
        { name: "delivery_fee_mmk", label: "Delivery fee (MMK)", required: true, type: "number" },
        {
          name: "agreement_note",
          label: "What the customer agreed to",
          required: true,
          multiline: true,
          hint: "Saved on the order and kept in the audit trail.",
        },
      ]
    case "verify_payment":
      return [
        {
          name: "decision",
          label: "Decision",
          required: true,
          choices: options.payment_decisions.map((value) => ({
            value,
            label: labelFor(PAYMENT_DECISION_LABELS, value),
          })),
        },
        {
          name: "payment_method_id",
          label: "Payment method",
          required: true,
          ...(paymentMethods.length
            ? { choices: paymentMethods.map((method) => ({ value: method.id, label: method.label })) }
            : { hint: describeMaxxError(paymentMethodsError ?? "PAYMENT_METHODS_NOT_CONFIGURED") }),
        },
        {
          name: "received_amount_mmk",
          label: "Received amount (MMK)",
          required: true,
          type: "number",
          hint: "An approval has to equal the order total.",
        },
        { name: "transaction_reference", label: "Transaction reference (optional)" },
        { name: "verification_note", label: "Note (optional)", multiline: true },
      ]
    case "submit_payment_proof":
      return [
        {
          name: "media",
          label: "Proof links",
          required: true,
          multiline: true,
          hint: "One URL per line; upload the file first.",
        },
        { name: "claimed_amount_mmk", label: "Claimed amount (MMK)", required: true, type: "number" },
        { name: "payer_note", label: "Payer note (optional)", multiline: true },
      ]
    case "dispatch":
      return busGate
        ? [
            { name: "transport_company_id", label: "Transport company id", required: true },
            { name: "bus_gate_name", label: "Bus gate", required: true },
            { name: "gate_branch", label: "Gate branch", required: true },
            { name: "receiver_name", label: "Receiver name", required: true },
            { name: "receiver_phone", label: "Receiver phone", required: true },
            { name: "consignment_reference", label: "Consignment number", required: true },
            { name: "consignment_receipt_image_url", label: "Consignment receipt image URL", required: true },
          ]
        : [
            { name: "courier_or_rider_name", label: "Rider or courier", required: true },
            { name: "tracking_reference", label: "Tracking number", required: true },
          ]
    case "update_delivery":
      return [
        {
          name: "delivery_status",
          label: "Delivery status",
          required: true,
          choices: options.delivery_statuses.map((value) => ({
            value,
            label: labelFor(DELIVERY_STATUS_LABELS, value),
          })),
        },
        { name: "note", label: "Note (optional)", multiline: true },
      ]
    case "resolve_refund":
      return [
        {
          name: "decision",
          label: "Result",
          required: true,
          choices: options.refund_decisions.map((value) => ({
            value,
            label: labelFor(REFUND_DECISION_LABELS, value),
          })),
        },
        {
          name: "refund_amount_mmk",
          label: "Refund amount (MMK)",
          required: true,
          type: "number",
          hint: "Has to match the amount the customer asked for.",
        },
        { name: "refund_method", label: "Refund method", required: true, placeholder: "KBZ transfer, cash..." },
        { name: "refund_reference", label: "Reference (optional)" },
        { name: "refund_reason", label: "Reason (optional)", multiline: true },
      ]
    case "cancel":
      return [
        {
          name: "cancel_reason",
          label: "Reason",
          required: true,
          choices: options.cancel_reasons.map((value) => ({
            value,
            label: labelFor(CANCEL_REASON_LABELS, value),
          })),
        },
      ]
    default:
      return []
  }
}


/** The request body for the action, in the shape its route validates. */
export function buildActionBody(
  action: MaxxStaffAction,
  fields: Record<string, string>,
  order: MaxxOrderDetail
): Record<string, unknown> {
  const busGate = isBusGate(order)

  switch (action) {
    case "confirm_details":
      return {
        customer_agreed: fields.customer_agreed === "yes",
        agreement_note: (fields.agreement_note ?? "").trim(),
        delivery_fee_mmk: Number(fields.delivery_fee_mmk || 0),
        delivery_details: busGate
          ? {
              transport_company_id: optional(fields.transport_company_id),
              bus_gate_name: optional(fields.bus_gate_name),
              gate_branch: optional(fields.gate_branch),
              receiver_name: optional(fields.receiver_name),
              receiver_phone: optional(fields.receiver_phone),
            }
          : { street: optional(fields.street), ward: optional(fields.ward) },
      }
    case "verify_payment":
      return {
        decision: fields.decision,
        received_amount_mmk: Number(fields.received_amount_mmk || 0),
        payment_method_id: (fields.payment_method_id ?? "").trim(),
        transaction_reference: optional(fields.transaction_reference),
        verification_note: optional(fields.verification_note),
      }
    case "submit_payment_proof":
      return {
        media: splitLines(fields.media),
        claimed_amount_mmk: Number(fields.claimed_amount_mmk || 0),
        payer_note: optional(fields.payer_note),
      }
    case "stage_preparing":
      return { stage: "preparing" }
    case "stage_packed":
      return { stage: "packed" }
    case "dispatch":
      return {
        dispatch_details: busGate
          ? {
              transport_company_id: optional(fields.transport_company_id),
              bus_gate_name: optional(fields.bus_gate_name),
              gate_branch: optional(fields.gate_branch),
              receiver_name: optional(fields.receiver_name),
              receiver_phone: optional(fields.receiver_phone),
              consignment_reference: optional(fields.consignment_reference),
              consignment_receipt_image_url: optional(fields.consignment_receipt_image_url),
            }
          : {
              courier_or_rider_name: optional(fields.courier_or_rider_name),
              tracking_reference: optional(fields.tracking_reference),
            },
      }
    case "update_delivery": {
      const note = optional(fields.note)
      return { delivery_status: fields.delivery_status, ...(note ? { details: { note } } : {}) }
    }
    case "resolve_refund":
      return {
        decision: fields.decision,
        refund_amount_mmk: Number(fields.refund_amount_mmk || 0),
        refund_method: (fields.refund_method ?? "").trim(),
        refund_reference: optional(fields.refund_reference),
        refund_reason: optional(fields.refund_reason),
      }
    case "cancel":
      return { cancel_reason: fields.cancel_reason }
    default:
      return {}
  }
}

type FieldProps = {
  spec: FieldSpec
  value: string
  onChange: (value: string) => void
}

function ActionField({ spec, value, onChange }: FieldProps) {
  const id = `maxx-action-${spec.name}`

  return (
    <div className="flex flex-col gap-y-2">
      <Label htmlFor={id} weight="plus">
        {spec.label}
      </Label>
      {spec.choices ? (
        <Select value={value} onValueChange={onChange}>
          <Select.Trigger id={id}>
            <Select.Value placeholder={`Choose ${spec.label.toLowerCase()}`} />
          </Select.Trigger>
          <Select.Content>
            {spec.choices.map((choice) => (
              <Select.Item key={choice.value} value={choice.value}>
                {choice.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      ) : spec.multiline ? (
        <Textarea
          id={id}
          value={value}
          placeholder={spec.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          type={spec.type === "number" ? "number" : "text"}
          value={value}
          placeholder={spec.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {spec.hint ? (
        <Text size="xsmall" className="text-ui-fg-subtle">
          {spec.hint}
        </Text>
      ) : null}
    </div>
  )
}


type ActionModalProps = {
  action: MaxxStaffAction | null
  order: MaxxOrderDetail
  options: MaxxStaffOptions
  paymentMethods: MaxxPaymentMethod[]
  paymentMethodsError: string | null
  onClose: () => void
  onSaved: () => void
}

/**
 * The modal for the action the staff member picked.
 *
 * The wrapper stays mounted and renders nothing without an action; the form
 * inside is keyed by the action, so picking another one starts from fresh
 * prefills. Keeping the field state out of a `useEffect` matters: the order query
 * refetches on window focus, and a new `options` array must not wipe what staff
 * already typed.
 */
export function MaxxOrderActionModal({
  action,
  order,
  options,
  paymentMethods,
  paymentMethodsError,
  onClose,
  onSaved,
}: ActionModalProps) {
  if (!action) return null

  return (
    <ActionForm
      key={action}
      action={action}
      order={order}
      options={options}
      paymentMethods={paymentMethods}
      paymentMethodsError={paymentMethodsError}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

type ActionFormProps = Omit<ActionModalProps, "action"> & { action: MaxxStaffAction }

function ActionForm({
  action,
  order,
  options,
  paymentMethods,
  paymentMethodsError,
  onClose,
  onSaved,
}: ActionFormProps) {
  const [fields, setFields] = useState<Record<string, string>>(() =>
    initialActionFields(action, order, options, paymentMethods)
  )
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const specs = actionFields(action, order, options, paymentMethods, paymentMethodsError)

  const submit = async () => {
    const missing = specs.filter((spec) => spec.required && !(fields[spec.name] ?? "").trim())
    if (missing.length) {
      setError(`Fill in: ${missing.map((spec) => spec.label).join(", ")}`)
      return
    }
    if (action === "confirm_details" && fields.customer_agreed !== "yes") {
      setError("Tick that the customer agreed to these delivery details.")
      return
    }

    setIsSaving(true)
    setError(null)
    try {
      await postMaxxOrderAction(order.id, action, buildActionBody(action, fields, order))
      toast.success(`${ACTION_LABELS[action]} - saved`)
      onSaved()
    } catch (cause) {
      setError(describeMaxxError(cause instanceof Error ? cause.message : "MAX_ORDER_ACTION_FAILED"))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <FocusModal
      open
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose()
      }}
    >
      <FocusModal.Content className="inset-0 m-auto h-fit max-h-[calc(100vh-32px)] w-[calc(100vw-32px)] max-w-[560px]">
        <div className="border-ui-border-base flex items-start justify-between gap-x-4 border-b px-6 py-4">
          <div className="flex min-w-0 flex-col gap-y-1">
            <FocusModal.Title asChild>
              <Heading level="h2">{ACTION_LABELS[action]}</Heading>
            </FocusModal.Title>
            <FocusModal.Description className="txt-compact-small text-ui-fg-subtle">
              {order.display_id} - {order.customer_name}
            </FocusModal.Description>
          </div>
          <FocusModal.Close asChild>
            <IconButton size="small" variant="transparent" type="button" aria-label="Close" disabled={isSaving}>
              <XMark />
            </IconButton>
          </FocusModal.Close>
        </div>
        <FocusModal.Body className="min-h-0 overflow-y-auto">
          <div className="flex flex-col gap-y-4 px-6 py-5">
            {error ? <Alert variant="error">{error}</Alert> : null}
            {action === "confirm_details" || action === "dispatch" ? (
              <Text size="small" className="text-ui-fg-subtle">
                Delivery: {labelFor(DELIVERY_PREFERENCE_LABELS, order.delivery_preference)} -{" "}
                {[order.township, order.region].filter(Boolean).join(", ")}
              </Text>
            ) : null}
            {action === "verify_payment" || action === "resolve_refund" ? (
              <Text size="small" className="text-ui-fg-subtle">
                Order total: {formatAmount(order.total_mmk)} MMK
              </Text>
            ) : null}
            {specs.map((spec) => (
              <ActionField
                key={spec.name}
                spec={spec}
                value={fields[spec.name] ?? ""}
                onChange={(value) =>
                  setFields((current) => ({ ...current, [spec.name]: value }))
                }
              />
            ))}
            {action === "confirm_details" ? (
              <div className="flex items-center gap-x-2">
                <Checkbox
                  id="maxx-action-customer-agreed"
                  checked={fields.customer_agreed === "yes"}
                  onCheckedChange={(checked) =>
                    setFields((current) => ({
                      ...current,
                      customer_agreed: checked === true ? "yes" : "",
                    }))
                  }
                />
                <Label htmlFor="maxx-action-customer-agreed">
                  The customer agreed to these delivery details and the fee
                </Label>
              </div>
            ) : null}
            {specs.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                This action has no fields; saving moves the order on.
              </Text>
            ) : null}
          </div>
        </FocusModal.Body>
        <FocusModal.Footer>
          <Button size="small" variant="secondary" onClick={onClose} disabled={isSaving}>
            {action === "cancel" ? "Back" : "Cancel"}
          </Button>
          <Button
            size="small"
            variant={action === "cancel" ? "danger" : "primary"}
            onClick={() => void submit()}
            isLoading={isSaving}
          >
            {action === "cancel" ? "Cancel order" : "Save"}
          </Button>
        </FocusModal.Footer>
      </FocusModal.Content>
    </FocusModal>
  )
}

