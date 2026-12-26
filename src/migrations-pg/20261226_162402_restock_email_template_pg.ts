import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "email_settings" ADD COLUMN "templates_back_in_stock_subject" varchar DEFAULT 'Back in stock: {item}';
  ALTER TABLE "email_settings" ADD COLUMN "templates_back_in_stock_body" varchar DEFAULT 'Hi there,

Good news: {item} is back in stock.

{productLink}

Stock is limited, so it may sell out again.

You are receiving this once because you asked us to tell you when it returned.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "email_settings" DROP COLUMN "templates_back_in_stock_subject";
  ALTER TABLE "email_settings" DROP COLUMN "templates_back_in_stock_body";`)
}
