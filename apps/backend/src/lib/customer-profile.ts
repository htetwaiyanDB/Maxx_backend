import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { updateCustomersWorkflow } from "@medusajs/medusa/core-flows"

type CustomerProfile = {
  name?: string | null
  email?: string | null
  phone?: string | null
}

export async function syncCustomerProfile(
  container: MedusaContainer,
  customerId: string,
  profile: CustomerProfile
) {
  const service = container.resolve(Modules.CUSTOMER)
  const [customer] = await service.listCustomers({ id: customerId }, { take: 1 })
  if (!customer) return

  const name = profile.name?.trim()
  const email = profile.email?.trim().toLowerCase()
  const phone = profile.phone?.trim()
  const update: { first_name?: string; email?: string; phone?: string; metadata?: Record<string, unknown> } = {}

  if (name && !customer.first_name && !customer.last_name) {
    update.first_name = name
    if (!customer.metadata?.name) {
      update.metadata = { ...customer.metadata, name }
    }
  }
  if (phone && !customer.phone) update.phone = phone
  if (email && !customer.email) {
    const owners = await service.listCustomers({ email }, { take: 2 })
    if (!owners.some((owner) => owner.id !== customerId)) update.email = email
  }

  if (Object.keys(update).length) {
    await updateCustomersWorkflow(container).run({ input: { selector: { id: customerId }, update } })
  }
}
