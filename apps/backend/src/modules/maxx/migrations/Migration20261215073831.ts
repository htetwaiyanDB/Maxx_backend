import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261215073831 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "maxx_site_content" drop constraint if exists "maxx_site_content_key_unique";`);
    this.addSql(`create table if not exists "maxx_site_content" ("id" text not null, "key" text not null, "content_my" jsonb not null, "content_en" jsonb not null, "is_published" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_site_content_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_maxx_site_content_key_unique" ON "maxx_site_content" ("key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_site_content_deleted_at" ON "maxx_site_content" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "maxx_site_content" cascade;`);
  }

}
