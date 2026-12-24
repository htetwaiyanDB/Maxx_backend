import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { requireCustomerId } from "../../../../../lib/request-auth"
import { MAXX_MODULE } from "../../../../../modules/maxx"

const DISPLAY_ID_PATTERN = /^MAXX-/i

function supportIsOpen(now: Date) {
  const hours = process.env.VIBER_SUPPORT_HOURS ?? "09:00-18:00"
  const [start, end] = hours.split("-")
  if (!start || !end) return false
  const local = new Intl.DateTimeFormat("en-GB", {
    timeZone: process.env.VIBER_SUPPORT_TIMEZONE ?? "Asia/Yangon",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const parts = Object.fromEntries(local.map((part) => [part.type, part.value]))
  if ((process.env.VIBER_SUPPORT_DAYS ?? "Mon,Tue,Wed,Thu,Fri,Sat").split(",").map((day) => day.trim()).includes(parts.weekday) === false) return false
  const minutes = Number(parts.hour) * 60 + Number(parts.minute)
  const startMinutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5))
  const endMinutes = Number(end.slice(0, 2)) * 60 + Number(end.slice(3, 5))
  return minutes >= startMinutes && minutes < endMinutes
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const customerId = requireCustomerId(req)
  if (!customerId) return res.status(401).json({ code: "CUSTOMER_AUTH_REQUIRED" })

  const orderId = String(req.params.order_id ?? "").trim()
  if (!orderId) return res.status(400).json({ code: "ORDER_ID_REQUIRED" })

  const service = req.scope.resolve(MAXX_MODULE)
  const [byId] = await service.listMaxxOrders({ id: orderId, customer_id: customerId }, { take: 1 })
  const order =
    byId ??
    (DISPLAY_ID_PATTERN.test(orderId)
      ? (
          await service.listMaxxOrders(
            { display_id: orderId.toUpperCase(), customer_id: customerId },
            { take: 1 }
          )
        )[0]
      : undefined)
  if (!order) return res.status(404).json({ code: "ORDER_NOT_FOUND" })

  const text = `MaxX order ${order.display_id}`
  const baseLink = process.env.VIBER_BUSINESS_LINK
  const enabled = process.env.VIBER_HANDOFF_ENABLED === "true" && Boolean(baseLink)
  let viberLink: string | null = null
  if (enabled) {
    const separator = baseLink!.includes("?") ? "&" : "?"
    viberLink = `${baseLink}${separator}text=${encodeURIComponent(text)}`
  }

  const isOpen = supportIsOpen(new Date())
  res.json({
    order_id: order.display_id,
    copyable_text: text,
    viber_enabled: enabled,
    viber_deep_link: viberLink,
    support_phone: process.env.VIBER_SUPPORT_PHONE ?? null,
    support_hours: process.env.VIBER_SUPPORT_HOURS ?? "09:00-18:00",
    support_timezone: process.env.VIBER_SUPPORT_TIMEZONE ?? "Asia/Yangon",
    is_open: isOpen,
    fallback_message: isOpen
      ? "Viber ကို မဖွင့်နိုင်ပါက အော်ဒါနံပါတ်ကို ကူးယူပြီး support ဖုန်းသို့ ဆက်သွယ်ပါ။"
      : "လက်ရှိအချိန်တွင် support ပိတ်ထားပါသည်။ အော်ဒါနံပါတ်ကို သိမ်းထားပြီး support ဖွင့်ချိန်တွင် ဆက်သွယ်ပါ။",
  })
}
