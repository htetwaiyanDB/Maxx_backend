import { defineRouteConfig } from "@medusajs/admin-sdk"
import { HandTruck } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "Transport Gates", icon: HandTruck })
const TransportGatesPage = () => <MaxxMerchandisingPage kind="transport" />
export default TransportGatesPage
