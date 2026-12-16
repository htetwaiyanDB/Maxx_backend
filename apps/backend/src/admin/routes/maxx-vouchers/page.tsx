import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Tag } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "MaxX Vouchers", icon: Tag })
const VouchersPage = () => <MaxxMerchandisingPage kind="voucher" />
export default VouchersPage
