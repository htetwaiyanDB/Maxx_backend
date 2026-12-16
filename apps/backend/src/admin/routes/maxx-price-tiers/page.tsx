import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Layers3 } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "Price Tiers", icon: Layers3 })
const PriceTiersPage = () => <MaxxMerchandisingPage kind="tier" />
export default PriceTiersPage
