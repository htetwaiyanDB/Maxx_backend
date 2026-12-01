import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import {
  MAXX_AFTER_SALES_CASE_TYPES,
  MAXX_AFTER_SALES_STATUSES,
  MAXX_DELIVERY_STATUSES,
  MAXX_ORDER_STATUSES,
  MAXX_PAYMENT_STATUSES,
} from "../../../lib/maxx-status";

/**
 * Indexes and status guards from DATABASE_SCHEMA_AUDIT.md (D1, D2, D9).
 *
 * The allowed values come from `src/lib/maxx-status.ts`, the same list the
 * mutation workflow validates against, so the database and the application can
 * never disagree.
 *
 * The constraints are added `not valid`: they reject every new write
 * immediately but never fail the deploy because of a row created while the
 * status columns were still free text. Once the data is clean, validate them:
 * `alter table "maxx_order" validate constraint "CHK_maxx_order_order_status";`
 */
export class Migration20261129120000 extends Migration {

  override async up(): Promise<void> {
    // Reports, cancellations and the reservation TTL job all filter these.
    this.addSql(`create index if not exists "IDX_maxx_order_customer_id" on "maxx_order" ("customer_id");`);
    this.addSql(`create index if not exists "IDX_maxx_order_phone_number" on "maxx_order" ("phone_number");`);
    this.addSql(`create index if not exists "IDX_maxx_order_status_created_at" on "maxx_order" ("order_status", "created_at" desc);`);
    this.addSql(`create index if not exists "IDX_maxx_order_payment_status_created_at" on "maxx_order" ("payment_status", "created_at" desc);`);
    this.addSql(`create index if not exists "IDX_maxx_order_voucher_code" on "maxx_order" ("voucher_code");`);
    this.addSql(`create index if not exists "IDX_maxx_order_reservation_expires_at" on "maxx_order" ("reservation_expires_at");`);

    // Append-only table: it grows fastest and is read by entity and by date.
    this.addSql(`create index if not exists "IDX_maxx_audit_event_entity" on "maxx_audit_event" ("entity_type", "entity_id");`);
    this.addSql(`create index if not exists "IDX_maxx_audit_event_created_at" on "maxx_audit_event" ("created_at" desc);`);

    this.addSql(`create index if not exists "IDX_maxx_after_sales_case_order_id" on "maxx_after_sales_case" ("order_id");`);
    this.addSql(`create index if not exists "IDX_maxx_after_sales_case_status_created_at" on "maxx_after_sales_case" ("status", "created_at" desc);`);

    this.addStatusCheck("maxx_order", "CHK_maxx_order_order_status", "order_status", MAXX_ORDER_STATUSES);
    this.addStatusCheck("maxx_order", "CHK_maxx_order_payment_status", "payment_status", MAXX_PAYMENT_STATUSES);
    this.addStatusCheck("maxx_order", "CHK_maxx_order_delivery_status", "delivery_status", MAXX_DELIVERY_STATUSES);
    this.addStatusCheck("maxx_after_sales_case", "CHK_maxx_after_sales_case_status", "status", MAXX_AFTER_SALES_STATUSES);
    this.addStatusCheck("maxx_after_sales_case", "CHK_maxx_after_sales_case_type", "case_type", MAXX_AFTER_SALES_CASE_TYPES);
  }

  /**
   * `not valid` keeps the deploy safe on legacy rows; `duplicate_object` keeps
   * the statement idempotent when a migration is re-run after a partial deploy.
   */
  private addStatusCheck(table: string, name: string, column: string, values: readonly string[]): void {
    const allowed = values.map((value) => `'${value}'`).join(", ");
    this.addSql(
      `do $$ begin alter table if exists "${table}" add constraint "${name}" check ("${column}" in (${allowed})) not valid; exception when duplicate_object then null; end $$;`
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "maxx_order" drop constraint if exists "CHK_maxx_order_order_status";`);
    this.addSql(`alter table if exists "maxx_order" drop constraint if exists "CHK_maxx_order_payment_status";`);
    this.addSql(`alter table if exists "maxx_order" drop constraint if exists "CHK_maxx_order_delivery_status";`);
    this.addSql(`alter table if exists "maxx_after_sales_case" drop constraint if exists "CHK_maxx_after_sales_case_status";`);
    this.addSql(`alter table if exists "maxx_after_sales_case" drop constraint if exists "CHK_maxx_after_sales_case_type";`);

    this.addSql(`drop index if exists "IDX_maxx_order_customer_id";`);
    this.addSql(`drop index if exists "IDX_maxx_order_phone_number";`);
    this.addSql(`drop index if exists "IDX_maxx_order_status_created_at";`);
    this.addSql(`drop index if exists "IDX_maxx_order_payment_status_created_at";`);
    this.addSql(`drop index if exists "IDX_maxx_order_voucher_code";`);
    this.addSql(`drop index if exists "IDX_maxx_order_reservation_expires_at";`);
    this.addSql(`drop index if exists "IDX_maxx_audit_event_entity";`);
    this.addSql(`drop index if exists "IDX_maxx_audit_event_created_at";`);
    this.addSql(`drop index if exists "IDX_maxx_after_sales_case_order_id";`);
    this.addSql(`drop index if exists "IDX_maxx_after_sales_case_status_created_at";`);
  }

}

