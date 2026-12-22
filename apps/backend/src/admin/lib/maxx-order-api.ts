import type { MaxxOrderDetailResponse, MaxxStaffAction } from "./maxx-order-types"
import { sdk } from "./client"

/**
 * The admin API behind the MaxX order screens.
 *
 * The shared Medusa SDK supplies the admin session and parses API errors.
 */

/** Route segment each action posts to, under `/admin/maxx/orders/:id/`. */
export const ACTION_PATHS: Record<MaxxStaffAction, string> = {
  confirm_details: "confirm-details",
  verify_payment: "verify-payment",
  submit_payment_proof: "payment-proof",
  stage_preparing: "fulfillment-stage",
  stage_packed: "fulfillment-stage",
  dispatch: "dispatch",
  update_delivery: "delivery-status",
  resolve_refund: "resolve-refund",
  cancel: "cancel",
}

export async function fetchMaxxOrderDetail(id: string): Promise<MaxxOrderDetailResponse> {
  return sdk.client.fetch<MaxxOrderDetailResponse>(`/admin/maxx/orders/${encodeURIComponent(id)}`)
}

export async function postMaxxOrderAction(
  id: string,
  action: MaxxStaffAction,
  body: Record<string, unknown>
): Promise<void> {
  await sdk.client.fetch(`/admin/maxx/orders/${encodeURIComponent(id)}/${ACTION_PATHS[action]}`, {
    method: "POST",
    body,
  })
}
