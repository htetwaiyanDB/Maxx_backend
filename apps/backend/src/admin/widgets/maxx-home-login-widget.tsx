import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useLayoutEffect } from "react"
import { useLocation, useNavigate } from "react-router-dom"

const MaxxHomeLoginWidget = () => {
  const location = useLocation()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    const destination = location.state?.from?.pathname ?? "/"
    if (destination === "/") {
      sessionStorage.setItem("maxx-admin-home-landing", "1")
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        {
          replace: true,
          state: {
            ...location.state,
            from: { ...location.state?.from, pathname: "/maxx-reports" },
          },
        }
      )
    }
  }, [location.hash, location.pathname, location.search, location.state, navigate])

  return null
}

export const config = defineWidgetConfig({ zone: "login.after" })

export default MaxxHomeLoginWidget
