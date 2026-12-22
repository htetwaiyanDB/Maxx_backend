import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Text } from "@medusajs/ui"
import { useIsFetching, useIsMutating } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { useNavigation } from "react-router-dom"

const MaxxLoadingIndicator = () => {
  const navigation = useNavigation()
  const fetching = useIsFetching()
  const mutating = useIsMutating()
  const pending = navigation.state !== "idle" || fetching > 0 || mutating > 0
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!pending) {
      setVisible(false)
      return
    }

    const timer = window.setTimeout(() => setVisible(true), 120)
    return () => window.clearTimeout(timer)
  }, [pending])

  if (!visible || !pending) return null

  return (
    <Text size="small" role="status" aria-live="polite" className="flex items-center gap-2 text-ui-fg-subtle">
      <span aria-hidden="true" className="block h-1 w-14 overflow-hidden rounded-full bg-ui-bg-subtle">
        <span className="maxx-navigation-progress block h-full w-5 rounded-full bg-ui-fg-interactive" style={{ animation: "maxx-navigation-progress 1.1s ease-in-out infinite" }} />
      </span>
      {navigation.state !== "idle" ? "Opening page…" : mutating ? "Saving…" : "Updating…"}
    </Text>
  )
}

export const config = defineWidgetConfig({ zone: "topbar" })

export default MaxxLoadingIndicator
