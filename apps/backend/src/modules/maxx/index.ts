import { Module } from "@medusajs/framework/utils"
import MaxxModuleService from "./service"

export const MAXX_MODULE = "maxx"

export default Module(MAXX_MODULE, {
  service: MaxxModuleService,
})
