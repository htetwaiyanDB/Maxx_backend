import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261214023822 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "custom_rbac_role_permission" drop constraint if exists "custom_rbac_role_permission_role_id_permission_id_unique";`);
    this.addSql(`alter table if exists "custom_rbac_role" drop constraint if exists "custom_rbac_role_slug_unique";`);
    this.addSql(`alter table if exists "custom_rbac_permission" drop constraint if exists "custom_rbac_permission_code_unique";`);
    this.addSql(`create table if not exists "custom_rbac_permission" ("id" text not null, "code" text not null, "resource" text not null, "action" text not null, "description" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "custom_rbac_permission_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_custom_rbac_permission_code_unique" ON "custom_rbac_permission" ("code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_rbac_permission_deleted_at" ON "custom_rbac_permission" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "custom_rbac_role" ("id" text not null, "name" text not null, "slug" text not null, "description" text null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "custom_rbac_role_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_custom_rbac_role_slug_unique" ON "custom_rbac_role" ("slug") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_rbac_role_deleted_at" ON "custom_rbac_role" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "custom_rbac_role_permission" ("id" text not null, "role_id" text not null, "permission_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "custom_rbac_role_permission_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_rbac_role_permission_role_id" ON "custom_rbac_role_permission" ("role_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_rbac_role_permission_permission_id" ON "custom_rbac_role_permission" ("permission_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_custom_rbac_role_permission_deleted_at" ON "custom_rbac_role_permission" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_custom_rbac_role_permission_role_id_permission_id_unique" ON "custom_rbac_role_permission" ("role_id", "permission_id") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "custom_rbac_role_permission" add constraint "custom_rbac_role_permission_role_id_foreign" foreign key ("role_id") references "custom_rbac_role" ("id") on update cascade on delete cascade;`);
    this.addSql(`alter table if exists "custom_rbac_role_permission" add constraint "custom_rbac_role_permission_permission_id_foreign" foreign key ("permission_id") references "custom_rbac_permission" ("id") on update cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "custom_rbac_role_permission" drop constraint if exists "custom_rbac_role_permission_permission_id_foreign";`);

    this.addSql(`alter table if exists "custom_rbac_role_permission" drop constraint if exists "custom_rbac_role_permission_role_id_foreign";`);

    this.addSql(`drop table if exists "custom_rbac_permission" cascade;`);

    this.addSql(`drop table if exists "custom_rbac_role" cascade;`);

    this.addSql(`drop table if exists "custom_rbac_role_permission" cascade;`);
  }

}
