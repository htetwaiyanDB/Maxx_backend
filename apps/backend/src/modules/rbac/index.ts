import { Module } from "@medusajs/framework/utils"
import RbacModuleService from "./service"

// Medusa 2.23 reserves "rbac" for its licensed module.
export const RBAC_MODULE = "custom_rbac"

export default Module(RBAC_MODULE, { service: RbacModuleService })
