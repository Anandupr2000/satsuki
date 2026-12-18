import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "home_page" ALTER COLUMN "hero_button_label" SET DEFAULT 'Explore';
  ALTER TABLE "site_settings" ADD COLUMN "footer_copyright" varchar DEFAULT '© {year} Satsuki. All rights reserved.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "home_page" ALTER COLUMN "hero_button_label" SET DEFAULT 'Shop the collection';
  ALTER TABLE "site_settings" DROP COLUMN "footer_copyright";`)
}
