import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261126064321 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "product_attribute_definition" drop constraint if exists "product_attribute_definition_key_unique";`);
    this.addSql(`alter table if exists "motorcycle_brand" drop constraint if exists "motorcycle_brand_slug_unique";`);
    this.addSql(`alter table if exists "maxx_voucher" drop constraint if exists "maxx_voucher_code_unique";`);
    this.addSql(`alter table if exists "maxx_order" drop constraint if exists "maxx_order_idempotency_key_unique";`);
    this.addSql(`alter table if exists "maxx_order" drop constraint if exists "maxx_order_display_id_unique";`);
    this.addSql(`create table if not exists "maxx_audit_event" ("id" text not null, "entity_type" text not null, "entity_id" text not null, "action" text not null, "actor_id" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_audit_event_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_audit_event_deleted_at" ON "maxx_audit_event" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "maxx_order" ("id" text not null, "display_id" text not null, "idempotency_key" text not null, "customer_id" text null, "customer_name" text not null, "phone_number" text not null, "region" text not null, "township" text not null, "delivery_preference" text not null, "order_status" text not null default 'pending', "payment_status" text not null default 'unpaid', "delivery_status" text not null default 'unfulfilled', "items_snapshot" jsonb not null, "subtotal_mmk" numeric not null, "discount_mmk" numeric not null default 0, "total_mmk" numeric not null, "voucher_code" text null, "viber_handoff_url" text null, "metadata" jsonb null, "raw_subtotal_mmk" jsonb not null, "raw_discount_mmk" jsonb not null default '{"value":"0","precision":20}', "raw_total_mmk" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_order_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_maxx_order_display_id_unique" ON "maxx_order" ("display_id") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_maxx_order_idempotency_key_unique" ON "maxx_order" ("idempotency_key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_order_deleted_at" ON "maxx_order" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "maxx_otp_challenge" ("id" text not null, "phone_number" text not null, "code_hash" text not null, "purpose" text not null, "attempts" integer not null default 0, "max_attempts" integer not null default 5, "expires_at" timestamptz not null, "verified_at" timestamptz null, "ip_address" text null, "device_id" text null, "metadata" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_otp_challenge_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_otp_challenge_deleted_at" ON "maxx_otp_challenge" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "maxx_voucher" ("id" text not null, "code" text not null, "discount_type" text not null, "discount_value" numeric not null, "starts_at" timestamptz null, "ends_at" timestamptz null, "minimum_order_mmk" numeric not null default 0, "total_usage_limit" integer null, "per_customer_usage_limit" integer null, "eligible_product_ids" jsonb null, "eligible_category_ids" jsonb null, "is_active" boolean not null default true, "raw_discount_value" jsonb not null, "raw_minimum_order_mmk" jsonb not null default '{"value":"0","precision":20}', "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "maxx_voucher_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_maxx_voucher_code_unique" ON "maxx_voucher" ("code") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_voucher_deleted_at" ON "maxx_voucher" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "motorcycle_brand" ("id" text not null, "name" text not null, "name_my" text null, "name_en" text null, "slug" text not null, "is_active" boolean not null default true, "sort_order" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "motorcycle_brand_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_motorcycle_brand_slug_unique" ON "motorcycle_brand" ("slug") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_motorcycle_brand_deleted_at" ON "motorcycle_brand" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "motorcycle_model" ("id" text not null, "brand_id" text not null, "name" text not null, "name_my" text null, "name_en" text null, "model_year" integer null, "trim" text null, "variant" text null, "metadata" jsonb null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "motorcycle_model_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_motorcycle_model_deleted_at" ON "motorcycle_model" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_attribute_definition" ("id" text not null, "key" text not null, "label_my" text not null, "label_en" text null, "field_type" text not null default 'text', "is_required" boolean not null default false, "is_visible" boolean not null default true, "sort_order" integer not null default 0, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_attribute_definition_pkey" primary key ("id"));`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_attribute_definition_key_unique" ON "product_attribute_definition" ("key") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_attribute_definition_deleted_at" ON "product_attribute_definition" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_attribute_value" ("id" text not null, "product_id" text not null, "definition_id" text not null, "value_my" text null, "value_en" text null, "value" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_attribute_value_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_attribute_value_deleted_at" ON "product_attribute_value" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "product_compatibility" ("id" text not null, "product_id" text not null, "variant_id" text null, "brand_id" text not null, "model_id" text null, "year_from" integer null, "year_to" integer null, "variant" text null, "is_guaranteed" boolean not null default false, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_compatibility_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_product_compatibility_deleted_at" ON "product_compatibility" ("deleted_at") WHERE deleted_at IS NULL;`);

    this.addSql(`create table if not exists "quantity_price_tier" ("id" text not null, "product_id" text null, "variant_id" text null, "min_qty" integer not null, "max_qty" integer null, "tier_price_mmk" numeric not null, "currency_code" text not null default 'mmk', "calculation_scope" text not null default 'per_variant', "is_active" boolean not null default true, "raw_tier_price_mmk" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "quantity_price_tier_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_quantity_price_tier_deleted_at" ON "quantity_price_tier" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "maxx_audit_event" cascade;`);

    this.addSql(`drop table if exists "maxx_order" cascade;`);

    this.addSql(`drop table if exists "maxx_otp_challenge" cascade;`);

    this.addSql(`drop table if exists "maxx_voucher" cascade;`);

    this.addSql(`drop table if exists "motorcycle_brand" cascade;`);

    this.addSql(`drop table if exists "motorcycle_model" cascade;`);

    this.addSql(`drop table if exists "product_attribute_definition" cascade;`);

    this.addSql(`drop table if exists "product_attribute_value" cascade;`);

    this.addSql(`drop table if exists "product_compatibility" cascade;`);

    this.addSql(`drop table if exists "quantity_price_tier" cascade;`);
  }

}
