import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { RbacUsersPanel } from "../components/rbac-users-panel"

const RbacUsersWidget = () => <RbacUsersPanel hideWhenForbidden />

export const config = defineWidgetConfig({ zone: "user.list.before" })

export default RbacUsersWidget
