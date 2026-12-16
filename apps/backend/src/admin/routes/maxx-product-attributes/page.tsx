import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "MaxX Attributes", icon: Tag })
const AttributesPage = () => <MaxxMerchandisingPage kind="attribute" />
export default AttributesPage
