import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261224144035 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_otp_challenge_ip_address_created_at" ON "maxx_otp_challenge" ("ip_address", "created_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_maxx_otp_challenge_phone_number_purpose_created_at" ON "maxx_otp_challenge" ("phone_number", "purpose", "created_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_maxx_otp_challenge_ip_address_created_at";`);
    this.addSql(`drop index if exists "IDX_maxx_otp_challenge_phone_number_purpose_created_at";`);
  }

}
