import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useLayoutEffect } from "react"
import { useNavigate } from "react-router-dom"

/** Keep old /app/orders links pointed at the MAXX order list. */
const MaxxOrdersWidget = () => {
  const navigate = useNavigate()

  useLayoutEffect(() => {
    navigate("/maxx-orders", { replace: true })
  }, [navigate])

  return null
}

export const config = defineWidgetConfig({
  zone: "order.list",
})

export default MaxxOrdersWidget
