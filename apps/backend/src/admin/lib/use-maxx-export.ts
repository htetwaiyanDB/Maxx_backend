import Medusa from "@medusajs/js-sdk"
import { toast } from "@medusajs/ui"
import { useMutation } from "@tanstack/react-query"

const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

type ExportRequest = {
  kind: "summary" | "orders"
  format: "csv" | "xlsx"
  query: string
}

export function useMaxxExport() {
  return useMutation({
    mutationFn: ({ kind, format, query }: ExportRequest) => sdk.client.fetch<{ transaction_id: string }>(
      `/admin/maxx/reports/export${query ? `?${query}` : ""}`,
      { method: "POST", body: { kind, format } }
    ),
    onSuccess: () => toast.info("Export started. The download will appear in Notifications when ready."),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not start export"),
  })
}
