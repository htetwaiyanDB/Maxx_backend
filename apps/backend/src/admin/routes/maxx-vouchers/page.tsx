import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ReceiptPercent } from "@medusajs/icons"
import { MaxxMerchandisingPage } from "../../components/maxx-merchandising-page"

export const config = defineRouteConfig({ label: "Vouchers", icon: ReceiptPercent })
const VouchersPage = () => <MaxxMerchandisingPage kind="voucher" />
export default VouchersPage
