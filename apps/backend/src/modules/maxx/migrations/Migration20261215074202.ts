import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261215074202 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "maxx_transport_gate" drop constraint if exists "maxx_transport_gate_code_unique";`);
    this.addSql(`create table if not exists "maxx_transport_gate" ("id" text not null, "code" text not null, "company_name" text not null, "gate_name" text not null, "region" text not null, "township" text null, "contact_phone" text null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_transport_gate_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_maxx_transport_gate_code_unique" ON "maxx_transport_gate" ("code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_transport_gate_deleted_at" ON "maxx_transport_gate" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`create index if not exists "IDX_maxx_transport_gate_region_active" on "maxx_transport_gate" ("region", "is_active", "company_name") where "deleted_at" is null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_maxx_transport_gate_region_active";`);
    this.addSql(`drop table if exists "maxx_transport_gate" cascade;`);
  }

}
