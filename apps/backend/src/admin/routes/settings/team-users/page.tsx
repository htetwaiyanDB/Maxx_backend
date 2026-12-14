import { RbacUsersPanel } from "../../../components/rbac-users-panel"

const TeamUsersPage = () => <RbacUsersPanel />

export const handle = { breadcrumb: () => "Users", permissions: "user:read" }

export default TeamUsersPage
