import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useEffect } from "react"
import { useLocation } from "react-router-dom"

const MaxxHomeLoginWidget = () => {
  const location = useLocation()

  useEffect(() => {
    const destination = location.state?.from?.pathname ?? "/"
    if (destination === "/") {
      sessionStorage.setItem("maxx-admin-home-landing", "1")
    }
  }, [location.state])

  return null
}

export const config = defineWidgetConfig({ zone: "login.after" })

export default MaxxHomeLoginWidget
