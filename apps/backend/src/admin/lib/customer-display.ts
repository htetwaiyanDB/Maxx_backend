type CustomerAddress = {
  first_name?: string | null
  last_name?: string | null
  is_default_shipping?: boolean
}

export type CustomerRow = {
  id: string
  email?: string | null
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  metadata?: Record<string, unknown> | null
  addresses?: CustomerAddress[] | null
  has_account?: boolean
  created_at?: string | null
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function fullName(firstName: unknown, lastName: unknown): string {
  return [text(firstName), text(lastName)].filter(Boolean).join(" ")
}

export function customerName(customer: CustomerRow): string {
  const direct = fullName(customer.first_name, customer.last_name)
  if (direct) return direct

  const metadataName = text(customer.metadata?.name)
  if (metadataName) return metadataName

  const shipping = customer.addresses?.find((address) => address.is_default_shipping)
  const shippingName = shipping && fullName(shipping.first_name, shipping.last_name)
  if (shippingName) return shippingName

  return customer.addresses?.map((address) => fullName(address.first_name, address.last_name)).find(Boolean) || "-"
}

export function customerContact(customer: CustomerRow): { value: string; kind: "email" | "phone" | "empty" } {
  const email = text(customer.email)
  if (email) return { value: email, kind: "email" }

  const phone = text(customer.phone) || text(customer.metadata?.phone) || text(customer.metadata?.phone_number)
  if (phone) return { value: phone, kind: "phone" }

  return { value: "-", kind: "empty" }
}
