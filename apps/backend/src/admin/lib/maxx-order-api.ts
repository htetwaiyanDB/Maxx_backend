import type { MaxxOrderDetailResponse, MaxxStaffAction } from "./maxx-order-types"

/**
 * The admin API behind the MaxX order screens.
 *
 * Admin routes are relative to the dashboard origin, and the session cookie is
 * what `authenticate("user")` checks, so every call sends credentials. A failure
 * throws the API's `code` (for example `ORDER_NOT_READY_FOR_DISPATCH`); the
 * screens turn it into a sentence with `describeMaxxError`.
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

async function readErrorCode(response: Response, fallback: string) {
  const body = (await response.json().catch(() => null)) as { code?: string } | null
  return body?.code ?? fallback
}

export async function fetchMaxxOrderDetail(id: string): Promise<MaxxOrderDetailResponse> {
  const response = await fetch(`/admin/maxx/orders/${encodeURIComponent(id)}`, {
    credentials: "include",
    headers: { accept: "application/json" },
  })
  if (!response.ok) throw new Error(await readErrorCode(response, `MAX_ORDER_REQUEST_FAILED_${response.status}`))
  return (await response.json()) as MaxxOrderDetailResponse
}

export async function postMaxxOrderAction(
  id: string,
  action: MaxxStaffAction,
  body: Record<string, unknown>
): Promise<void> {
  const response = await fetch(
    `/admin/maxx/orders/${encodeURIComponent(id)}/${ACTION_PATHS[action]}`,
    {
      method: "POST",
      credentials: "include",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body),
    }
  )
  if (!response.ok) throw new Error(await readErrorCode(response, `MAX_ORDER_ACTION_FAILED_${response.status}`))
}
