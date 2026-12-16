import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261215073346 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "maxx_order" add column if not exists "assigned_staff_id" text null;`);
    this.addSql(`create index if not exists "IDX_maxx_order_assigned_staff_status" on "maxx_order" ("assigned_staff_id", "order_status", "created_at" desc) where "deleted_at" is null;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_maxx_order_assigned_staff_status";`);
    this.addSql(`alter table if exists "maxx_order" drop column if exists "assigned_staff_id";`);
  }

}
