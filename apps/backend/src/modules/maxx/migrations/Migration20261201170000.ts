import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/**
 * `smspoh-verify` leaves code generation to the gateway, so the challenge row
 * has no local hash to store - only the gateway request id in `metadata`. Every
 * other provider keeps writing a hash, so the column stays in place and simply
 * accepts `null`.
 */
export class Migration20261201170000 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "maxx_otp_challenge" alter column "code_hash" drop not null;`)
  }

  override async down(): Promise<void> {
    this.addSql(`delete from "maxx_otp_challenge" where "code_hash" is null;`)
    this.addSql(`alter table if exists "maxx_otp_challenge" alter column "code_hash" set not null;`)
  }

}
