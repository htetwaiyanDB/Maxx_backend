import { defineWidgetConfig } from "@medusajs/admin-sdk"
import Medusa, { FetchError } from "@medusajs/js-sdk"
import { useQuery } from "@tanstack/react-query"
import { useEffect, useLayoutEffect } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { canOpenSettings, firstAllowedPage, isPublicAuthPage, permissionForPage } from "../lib/rbac-page-permissions"

type Access = { user_id: string; is_super_admin: boolean; permissions: string[] }

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })
const homeLandingKey = "maxx-admin-home-landing"

function sidebarPath(anchor: HTMLAnchorElement): string | null {
  const url = new URL(anchor.href)
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/app/")) return null
  return url.pathname.slice(4)
}

function hideDeniedSidebarLinks(access: Access | undefined) {
  const codes = new Set(access?.permissions ?? [])
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>("aside a[href]")) {
    const path = sidebarPath(anchor)
    if (!path) continue
    const required = permissionForPage(path)
    const denied = !access?.is_super_admin && (path === "/settings"
      ? !canOpenSettings(codes)
      : required !== null && !codes.has(required))
    const target = anchor.closest("li") ?? (anchor.parentElement?.classList.contains("w-full")
      ? anchor.parentElement.parentElement
      : anchor.parentElement)
    if (target) target.toggleAttribute("data-maxx-rbac-hidden", denied)
  }
}

const RbacNavigationWidget = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { data, error, isPending } = useQuery({
    queryKey: ["custom-rbac-navigation-access"],
    queryFn: () => sdk.client.fetch<Access>("/admin/rbac/me"),
    staleTime: 30_000,
  })

  useLayoutEffect(() => {
    if (isPublicAuthPage(location.pathname)) return
    if (location.pathname === "/") {
      sessionStorage.setItem(homeLandingKey, "1")
    }
    if (sessionStorage.getItem(homeLandingKey) === "1") {
      if (isPending) return
      sessionStorage.removeItem(homeLandingKey)
      if (data?.is_super_admin || data?.permissions.includes("reports:read")) {
        navigate("/maxx-reports", { replace: true })
        return
      }
    }
    if (location.pathname === "/orders" || location.pathname.startsWith("/orders/") ||
        location.pathname === "/draft-orders" || location.pathname.startsWith("/draft-orders/")) {
      navigate("/maxx-orders", { replace: true })
      return
    }
    if (error instanceof FetchError && error.status === 401) {
      navigate("/login", { replace: true })
      return
    }
    if (isPending) return
    const codes = new Set(data?.permissions ?? [])
    if (data?.is_super_admin) return
    if (location.pathname === "/settings") {
      if (!canOpenSettings(codes)) navigate(firstAllowedPage(codes), { replace: true })
    } else if (location.pathname !== "/") {
      const required = permissionForPage(location.pathname)
      if (required !== null && !codes.has(required)) navigate(firstAllowedPage(codes), { replace: true })
    }
  }, [data, error, isPending, location.pathname, navigate])

  useEffect(() => {
    if (isPending) return
    const refresh = () => hideDeniedSidebarLinks(data)
    refresh()
    const observer = new MutationObserver(refresh)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [data, isPending, location.pathname])

  useEffect(() => {
    const style = document.createElement("style")
    style.textContent = `[data-maxx-rbac-hidden]{display:none!important}${isPending ? "aside{visibility:hidden}" : ""}`
    document.head.append(style)
    return () => style.remove()
  }, [isPending])

  return null
}

export const config = defineWidgetConfig({ zone: "topbar" })

export default RbacNavigationWidget
