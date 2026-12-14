import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { useLayoutEffect } from "react"
import { useLocation, useNavigate } from "react-router-dom"

const RbacUsersWidget = () => {
  const location = useLocation()
  const navigate = useNavigate()

  useLayoutEffect(() => {
    if (location.pathname.replace(/\/$/, "") === "/settings/users") {
      navigate(`/settings/team-users${location.search}`, { replace: true })
    }
  }, [location.pathname, location.search, navigate])

  return null
}

export const config = defineWidgetConfig({ zone: "user.list" })

export default RbacUsersWidget
