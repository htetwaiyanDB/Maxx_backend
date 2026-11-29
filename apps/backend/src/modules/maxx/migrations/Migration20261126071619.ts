import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126071619 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "maxx_after_sales_case" ("id" text not null, "order_id" text not null, "customer_id" text null, "case_type" text not null, "status" text not null default 'open', "item_references" jsonb null, "notes" text null, "photo_urls" jsonb null, "resolution" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_after_sales_case_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_after_sales_case_deleted_at" ON "maxx_after_sales_case" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`alter table if exists "maxx_order" add column if not exists "delivery_fee_mmk" numeric not null default 0, add column if not exists "delivery_details" jsonb null, add column if not exists "payment_instructions" jsonb null, add column if not exists "payment_evidence" jsonb null, add column if not exists "payment_verification" jsonb null, add column if not exists "dispatch_details" jsonb null, add column if not exists "delivery_tracking" jsonb null, add column if not exists "reservation_expires_at" timestamptz null, add column if not exists "confirmed_at" timestamptz null, add column if not exists "cancelled_reason" text null, add column if not exists "raw_delivery_fee_mmk" jsonb not null default '{"value":"0","precision":20}';`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "maxx_after_sales_case" cascade;`);

    this.addSql(`alter table if exists "maxx_order" drop column if exists "delivery_fee_mmk", drop column if exists "delivery_details", drop column if exists "payment_instructions", drop column if exists "payment_evidence", drop column if exists "payment_verification", drop column if exists "dispatch_details", drop column if exists "delivery_tracking", drop column if exists "reservation_expires_at", drop column if exists "confirmed_at", drop column if exists "cancelled_reason", drop column if exists "raw_delivery_fee_mmk";`);
  }

}
