import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework/subscribers"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type MaxxEvent = { order_id?: string; display_id?: string; staff_id?: string; reason?: string }

export default async function maxxNotificationDispatcher({ event, container }: SubscriberArgs<MaxxEvent>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const endpoint = process.env.MAXX_NOTIFICATION_WEBHOOK_URL
  if (!endpoint) {
    logger.info(`MaxX notification hook received ${event.name}; webhook is not configured.`)
    return
  }
  const body = JSON.stringify({ event: event.name, data: event.data, sent_at: new Date().toISOString() })
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(process.env.MAXX_NOTIFICATION_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.MAXX_NOTIFICATION_WEBHOOK_TOKEN}` } : {}),
        },
        body,
        signal: AbortSignal.timeout(10_000),
      })
      if (response.ok) return
      if (response.status !== 429 && response.status < 500) {
        logger.warn(`MaxX notification webhook returned HTTP ${response.status} for ${event.name}.`)
        return
      }
      logger.warn(`MaxX notification webhook returned retryable HTTP ${response.status} for ${event.name}.`)
    } catch (error) {
      logger.warn(`MaxX notification webhook request failed for ${event.name}: ${String(error)}`)
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** (attempt - 1)))
  }
}

export const config: SubscriberConfig = {
  event: [
    "maxx.order.created",
    "maxx.order.payment_verified",
    "maxx.order.confirmed",
    "maxx.payment.instructions_sent",
    "maxx.order.dispatched",
    "maxx.order.cancelled",
    "maxx.delivery.arrived_at_gate",
  ],
}
