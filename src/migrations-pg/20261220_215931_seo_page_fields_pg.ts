import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "seo_shop_meta_title" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_shop_meta_description" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_shop_meta_image_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_shop_og_title" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_shop_og_description" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_shop_og_image_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_meta_title" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_meta_description" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_meta_image_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_og_title" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_og_description" varchar;
  ALTER TABLE "site_settings" ADD COLUMN "seo_collections_og_image_id" integer;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_shop_meta_image_id_media_id_fk" FOREIGN KEY ("seo_shop_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_shop_og_image_id_media_id_fk" FOREIGN KEY ("seo_shop_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_collections_meta_image_id_media_id_fk" FOREIGN KEY ("seo_collections_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_collections_og_image_id_media_id_fk" FOREIGN KEY ("seo_collections_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "site_settings_seo_shop_seo_shop_meta_image_idx" ON "site_settings" USING btree ("seo_shop_meta_image_id");
  CREATE INDEX "site_settings_seo_shop_seo_shop_og_image_idx" ON "site_settings" USING btree ("seo_shop_og_image_id");
  CREATE INDEX "site_settings_seo_collections_seo_collections_meta_image_idx" ON "site_settings" USING btree ("seo_collections_meta_image_id");
  CREATE INDEX "site_settings_seo_collections_seo_collections_og_image_idx" ON "site_settings" USING btree ("seo_collections_og_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_shop_meta_image_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_shop_og_image_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_collections_meta_image_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_collections_og_image_id_media_id_fk";
  
  DROP INDEX "site_settings_seo_shop_seo_shop_meta_image_idx";
  DROP INDEX "site_settings_seo_shop_seo_shop_og_image_idx";
  DROP INDEX "site_settings_seo_collections_seo_collections_meta_image_idx";
  DROP INDEX "site_settings_seo_collections_seo_collections_og_image_idx";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_meta_title";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_meta_description";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_meta_image_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_og_title";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_og_description";
  ALTER TABLE "site_settings" DROP COLUMN "seo_shop_og_image_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_meta_title";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_meta_description";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_meta_image_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_og_title";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_og_description";
  ALTER TABLE "site_settings" DROP COLUMN "seo_collections_og_image_id";`)
}
