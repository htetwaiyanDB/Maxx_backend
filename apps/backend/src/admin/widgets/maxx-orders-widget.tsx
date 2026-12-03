import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useLayoutEffect } from "react"
import { useNavigate } from "react-router-dom"

/** Open the MaxX order list when staff select the built-in Orders sidebar item. */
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
