import { z } from "@medusajs/framework/zod"

export const createRoleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  is_active: z.boolean().optional(),
  permission_ids: z.array(z.string().min(1)).max(500).default([]),
}).strict()

export const assignUserRolesSchema = z.object({
  role_ids: z.array(z.string().min(1)).max(500),
}).strict()

export const createAdminUserSchema = z.object({
  email: z.email().trim().toLowerCase().max(255),
  password: z.string().min(12).max(128),
  role_id: z.string().min(1),
  first_name: z.string().trim().max(120).optional(),
  last_name: z.string().trim().max(120).optional(),
}).strict()

export const updateAdminUserSchema = z.object({
  first_name: z.string().trim().min(1).max(120),
  last_name: z.string().trim().max(120),
}).strict()

export const listRbacSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
})

export const listRbacUsersSchema = listRbacSchema.extend({
  q: z.string().trim().max(120).optional(),
})

export const createPermissionSchema = z.object({
  resource: z.string().regex(/^[a-z][a-z0-9_-]*$/).max(80),
  action: z.string().regex(/^[a-z][a-z0-9_-]*$/).max(80),
  code: z.string().max(161),
  description: z.string().trim().max(1000).nullable().optional(),
}).strict().refine((value) => value.code === `${value.resource}:${value.action}`, { message: "Code must equal resource:action", path: ["code"] })

export const updateRolePermissionsSchema = z.object({
  permission_ids: z.array(z.string().min(1)).max(500),
}).strict()
