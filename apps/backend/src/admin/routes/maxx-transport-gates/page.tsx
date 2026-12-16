import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "MaxX Transport Gates", icon: Tag })
const TransportGatesPage = () => <MaxxMerchandisingPage kind="transport" />
export default TransportGatesPage
