import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261215090000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create index if not exists "IDX_maxx_otp_phone_purpose_created" on "maxx_otp_challenge" ("phone_number", "purpose", "created_at" desc) where "deleted_at" is null;`)
    this.addSql(`create index if not exists "IDX_motorcycle_model_brand_active" on "motorcycle_model" ("brand_id", "is_active") where "deleted_at" is null;`)
    this.addSql(`create index if not exists "IDX_product_compatibility_brand_model" on "product_compatibility" ("brand_id", "model_id", "product_id") where "deleted_at" is null;`)
    this.addSql(`create index if not exists "IDX_product_compatibility_product" on "product_compatibility" ("product_id") where "deleted_at" is null;`)
    this.addSql(`create index if not exists "IDX_product_attribute_value_product" on "product_attribute_value" ("product_id", "definition_id") where "deleted_at" is null;`)
    this.addSql(`create index if not exists "IDX_quantity_price_tier_variant_active" on "quantity_price_tier" ("variant_id", "is_active", "min_qty") where "deleted_at" is null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_maxx_otp_phone_purpose_created";`)
    this.addSql(`drop index if exists "IDX_motorcycle_model_brand_active";`)
    this.addSql(`drop index if exists "IDX_product_compatibility_brand_model";`)
    this.addSql(`drop index if exists "IDX_product_compatibility_product";`)
    this.addSql(`drop index if exists "IDX_product_attribute_value_product";`)
    this.addSql(`drop index if exists "IDX_quantity_price_tier_variant_active";`)
  }
}
