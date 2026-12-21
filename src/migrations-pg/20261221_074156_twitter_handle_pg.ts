import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "seo_twitter_handle" varchar;
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_seo_twitter_handle" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "seo_twitter_handle";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_seo_twitter_handle";`)
}
