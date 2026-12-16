/**
 * Shapes of the staff order API (`GET /admin/maxx/orders/:id` and the
 * `POST /admin/maxx/orders/:id/*` actions).
 *
 * They mirror `src/lib/maxx-admin-order-detail.ts` on the backend. The two halves
 * cannot share a file: the backend module imports Medusa framework code, which
 * has no place in the admin bundle.
 */

export type MaxxStaffAction =
  | "confirm_details"
  | "verify_payment"
  | "submit_payment_proof"
  | "stage_preparing"
  | "stage_packed"
  | "dispatch"
  | "update_delivery"
  | "resolve_refund"
  | "cancel"

export type MaxxStaffActionState = { allowed: boolean; reason: string | null }

export type MaxxOrderItem = {
  product_id: string | null
  variant_id: string | null
  title: string
  variant_title: string | null
  thumbnail: string | null
  quantity: number
  unit_price_mmk: number
  line_total_mmk: number
}

export type MaxxOrderDetail = {
  id: string
  display_id: string
  customer_id: string | null
  customer_name: string
  phone_number: string
  assigned_staff_id: string | null
  region: string
  township: string
  delivery_preference: string
  delivery_details: Record<string, unknown> | null
  order_status: string
  payment_status: string
  delivery_status: string
  subtotal_mmk: number
  discount_mmk: number
  delivery_fee_mmk: number
  total_mmk: number
  voucher_code: string | null
  cancelled_reason: string | null
  items: MaxxOrderItem[]
  item_count: number
  metadata: Record<string, unknown> | null
  payment_instructions: unknown
  payment_evidence: unknown
  payment_verification: Record<string, unknown> | null
  dispatch_details: Record<string, unknown> | null
  delivery_tracking: Record<string, unknown> | null
  viber_handoff_url: string | null
  created_at: string | null
  updated_at: string | null
  confirmed_at: string | null
  reservation_expires_at: string | null
  allowed_actions: Record<MaxxStaffAction, MaxxStaffActionState>
}

export type MaxxOrderTimelineEntry = {
  id: string
  action: string
  actor_id: string | null
  occurred_at: string | null
  reason: string | null
  changes: Record<string, unknown> | null
}

export type MaxxStaffOptions = {
  cancel_reasons: string[]
  payment_decisions: string[]
  fulfillment_stages: string[]
  delivery_statuses: string[]
  refund_decisions: string[]
  delivery_preferences: string[]
}

export type MaxxPaymentMethod = { id: string; label: string }

export type MaxxOrderDetailResponse = {
  order: MaxxOrderDetail
  timeline: MaxxOrderTimelineEntry[]
  options: MaxxStaffOptions
  payment_methods: MaxxPaymentMethod[]
  payment_methods_error: string | null
}
