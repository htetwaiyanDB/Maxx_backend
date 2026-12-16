import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import Medusa from "@medusajs/js-sdk"
import { Alert, Button, Container, Heading, Label, Select, Switch, Text, Textarea } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState, type FormEvent } from "react"
import { useCustomRbacAccess } from "../../../lib/use-custom-rbac-access"

type Item = { key: string; content_my: unknown; content_en: unknown; is_published: boolean; updated_at: string }
const sdk = new Medusa({ baseUrl: "/", debug: false, auth: { type: "session" } })

export const config = defineRouteConfig({ label: "MaxX Site Content", icon: Tag })

const SiteContentPage = () => {
  const canWrite = useCustomRbacAccess("site-content:write")
  const queryClient = useQueryClient()
  const [key, setKey] = useState("home-banners")
  const [myJson, setMyJson] = useState("{}")
  const [enJson, setEnJson] = useState("{}")
  const [published, setPublished] = useState(false)
  const [formError, setFormError] = useState("")
  const { data, isLoading, error } = useQuery({
    queryKey: ["maxx-site-content"],
    queryFn: () => sdk.client.fetch<{ keys: string[]; items: Item[] }>("/admin/maxx/site-content"),
  })
  const selected = data?.items.find((item) => item.key === key)
  useEffect(() => {
    setMyJson(JSON.stringify(selected?.content_my ?? {}, null, 2))
    setEnJson(JSON.stringify(selected?.content_en ?? {}, null, 2))
    setPublished(selected?.is_published ?? false)
    setFormError("")
  }, [key, selected?.updated_at])
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => sdk.client.fetch(`/admin/maxx/site-content/${encodeURIComponent(key)}`, {
      method: "POST", body,
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["maxx-site-content"] })
      setFormError("")
    },
    onError: (cause) => setFormError(cause instanceof Error ? cause.message : "Could not save content"),
  })
  function submit(event: FormEvent) {
    event.preventDefault()
    try { save.mutate({ content_my: JSON.parse(myJson), content_en: JSON.parse(enJson), is_published: published }) }
    catch { setFormError("Both language fields must contain valid JSON.") }
  }
  return <Container className="flex flex-col gap-5 p-6">
    <div><Heading>Site content</Heading><Text size="small" className="text-ui-fg-subtle">Edit bilingual home banners and information pages. Publish only after review.</Text></div>
    {error && <Alert variant="error">Could not load site content.</Alert>}
    {isLoading && <Text>Loading...</Text>}
    {data && <form onSubmit={submit} className="flex max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2"><Label>Page</Label><Select value={key} onValueChange={setKey}>
        <Select.Trigger><Select.Value /></Select.Trigger><Select.Content>{data.keys.map((entry) => <Select.Item key={entry} value={entry}>{entry}</Select.Item>)}</Select.Content>
      </Select></div>
      <Text size="small" className="text-ui-fg-subtle">{key === "home-banners"
        ? 'Use {"slides":[{"image_url":"https://...","eyebrow":"...","title":"...","text":"...","action":"...","action_url":"/products"}]}'
        : 'Use {"eyebrow":"...","title":"...","intro":"...","sections":[{"heading":"...","body":["..."]}]}'}</Text>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2"><Label htmlFor="content-my">Myanmar JSON</Label><Textarea id="content-my" rows={18} value={myJson} disabled={!canWrite} onChange={(event) => setMyJson(event.target.value)} /></div>
        <div className="flex flex-col gap-2"><Label htmlFor="content-en">English JSON</Label><Textarea id="content-en" rows={18} value={enJson} disabled={!canWrite} onChange={(event) => setEnJson(event.target.value)} /></div>
      </div>
      <div className="flex items-center gap-3"><Switch id="published" checked={published} disabled={!canWrite} onCheckedChange={setPublished} /><Label htmlFor="published">Published</Label></div>
      {formError && <Alert variant="error">{formError}</Alert>}
      {canWrite && <Button type="submit" isLoading={save.isPending}>Save content</Button>}
    </form>}
  </Container>
}

export default SiteContentPage
