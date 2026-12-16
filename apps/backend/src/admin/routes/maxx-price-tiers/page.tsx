import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "MaxX Price Tiers", icon: Tag })
const PriceTiersPage = () => <MaxxMerchandisingPage kind="tier" />
export default PriceTiersPage
