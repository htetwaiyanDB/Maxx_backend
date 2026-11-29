import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261127093622 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "maxx_otp_challenge" add column if not exists "is_used" boolean not null default false;`);
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "maxx_otp_challenge" drop column if exists "is_used";`);
  }

}
