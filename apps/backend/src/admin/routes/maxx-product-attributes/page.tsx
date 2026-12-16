import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Adjustments } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "Attributes", icon: Adjustments })
const AttributesPage = () => <MaxxMerchandisingPage kind="attribute" />
export default AttributesPage
