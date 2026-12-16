export const siteContentKeys = ["home-banners", "about", "contact", "faq", "delivery-policy", "return-refund-policy"] as const
export type SiteContentKey = typeof siteContentKeys[number]

export function isSiteContentKey(value: unknown): value is SiteContentKey {
  return typeof value === "string" && siteContentKeys.includes(value as SiteContentKey)
}

function text(value: unknown, max = 4000): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max
}

function safeUrl(value: unknown): value is string {
  return typeof value === "string" && value.length <= 1000 &&
    (value.startsWith("/") && !value.startsWith("//") || /^https:\/\//i.test(value))
}

export function validSiteContent(key: SiteContentKey, value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const data = value as Record<string, unknown>
  if (key === "home-banners") {
    return Array.isArray(data.slides) && data.slides.length > 0 && data.slides.length <= 5 &&
      data.slides.every((slide: unknown) => {
        if (!slide || typeof slide !== "object") return false
        const item = slide as Record<string, unknown>
        return safeUrl(item.image_url) && text(item.eyebrow, 100) && text(item.title, 200) &&
          text(item.text, 500) && text(item.action, 100) && safeUrl(item.action_url)
      })
  }
  return text(data.eyebrow, 100) && text(data.title, 200) && text(data.intro, 1000) &&
    Array.isArray(data.sections) && data.sections.length <= 20 &&
    data.sections.every((section: unknown) => {
      if (!section || typeof section !== "object") return false
      const item = section as Record<string, unknown>
      return text(item.heading, 200) && Array.isArray(item.body) && item.body.length <= 20 &&
        item.body.every((line: unknown) => text(line, 2000))
    })
}
