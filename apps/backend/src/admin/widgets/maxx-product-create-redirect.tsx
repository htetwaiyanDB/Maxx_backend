import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { FocusModal } from "@medusajs/ui"
import { useEffect, useLayoutEffect } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import MaxxCreateProductPage from "../routes/maxx-create-product/page"

const MaxxProductCreateRedirect = () => {
  const location = useLocation()
  const navigate = useNavigate()

  // The built-in Create action is a link to /products/create. Intercept its
  // activation before React Router mounts the built-in modal.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (location.pathname.replace(/\/$/, "") !== "/products" ||
        event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const target = event.target
      const link = target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null
      if (!link) return
      const path = new URL(link.href, window.location.href).pathname.replace(/\/$/, "")
      if (!path.endsWith("/products/create")) return
      event.preventDefault()
      event.stopPropagation()
      navigate("/products?maxx-create=1")
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [location.pathname, navigate])

  useLayoutEffect(() => {
    if (location.pathname.replace(/\/$/, "") === "/products/create") {
      navigate("/products?maxx-create=1", { replace: true })
    }
  }, [location.pathname, navigate])

  const open = location.pathname.replace(/\/$/, "") === "/products" &&
    new URLSearchParams(location.search).get("maxx-create") === "1"

  return (
    <FocusModal open={open} onOpenChange={(nextOpen) => {
      if (!nextOpen) navigate("/products", { replace: true })
    }}>
      <FocusModal.Content className="inset-0 m-auto flex h-[min(90dvh,850px)] w-[min(960px,calc(100vw-24px))] flex-col">
        <FocusModal.Header><FocusModal.Title>Create product</FocusModal.Title></FocusModal.Header>
        <FocusModal.Body className="min-h-0 overflow-y-auto">
          {open && <MaxxCreateProductPage inModal />}
        </FocusModal.Body>
      </FocusModal.Content>
    </FocusModal>
  )
}

export const config = defineWidgetConfig({ zone: "topbar", id: "maxx-product-create-redirect" })
export default MaxxProductCreateRedirect
