import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useLayoutEffect } from "react"
import { useLocation, useNavigate } from "react-router-dom"

const MaxxCustomersWidget = () => {
  const location = useLocation()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    if (location.pathname.replace(/\/$/, "") === "/customers") {
      navigate(`/maxx-customers${location.search}`, { replace: true })
    }
  }, [location.pathname, location.search, navigate])

  return null
}

export const config = defineWidgetConfig({ zone: "customer.list" })

export default MaxxCustomersWidget
