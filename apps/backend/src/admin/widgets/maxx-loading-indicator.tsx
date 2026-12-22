import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Text } from "@medusajs/ui"
import { useIsFetching, useIsMutating } from "@tanstack/react-query"

const MaxxLoadingIndicator = () => {
  const pending = useIsFetching() + useIsMutating()

  if (!pending) return null

  return (
    <Text size="small" role="status" aria-live="polite" className="flex items-center gap-2 text-ui-fg-subtle">
      <span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-ui-border-strong border-t-ui-fg-interactive" />
      Loading…
    </Text>
  )
}

export const config = defineWidgetConfig({ zone: "topbar" })

export default MaxxLoadingIndicator
