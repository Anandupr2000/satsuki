import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "products" ADD COLUMN "seo_meta_title" varchar;
  ALTER TABLE "products" ADD COLUMN "seo_meta_description" varchar;
  ALTER TABLE "products" ADD COLUMN "seo_meta_image_id" integer;
  ALTER TABLE "products" ADD COLUMN "seo_og_title" varchar;
  ALTER TABLE "products" ADD COLUMN "seo_og_description" varchar;
  ALTER TABLE "products" ADD COLUMN "seo_og_image_id" integer;
  ALTER TABLE "product_collections" ADD COLUMN "seo_meta_title" varchar;
  ALTER TABLE "product_collections" ADD COLUMN "seo_meta_description" varchar;
  ALTER TABLE "product_collections" ADD COLUMN "seo_meta_image_id" integer;
  ALTER TABLE "product_collections" ADD COLUMN "seo_og_title" varchar;
  ALTER TABLE "product_collections" ADD COLUMN "seo_og_description" varchar;
  ALTER TABLE "product_collections" ADD COLUMN "seo_og_image_id" integer;
  ALTER TABLE "site_settings" ADD COLUMN "seo_og_image_id" integer;
  ALTER TABLE "home_page" ADD COLUMN "seo_meta_title" varchar;
  ALTER TABLE "home_page" ADD COLUMN "seo_meta_description" varchar;
  ALTER TABLE "home_page" ADD COLUMN "seo_meta_image_id" integer;
  ALTER TABLE "home_page" ADD COLUMN "seo_og_title" varchar;
  ALTER TABLE "home_page" ADD COLUMN "seo_og_description" varchar;
  ALTER TABLE "home_page" ADD COLUMN "seo_og_image_id" integer;
  ALTER TABLE "products" ADD CONSTRAINT "products_seo_meta_image_id_media_id_fk" FOREIGN KEY ("seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products" ADD CONSTRAINT "products_seo_og_image_id_media_id_fk" FOREIGN KEY ("seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "product_collections" ADD CONSTRAINT "product_collections_seo_meta_image_id_media_id_fk" FOREIGN KEY ("seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "product_collections" ADD CONSTRAINT "product_collections_seo_og_image_id_media_id_fk" FOREIGN KEY ("seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_seo_og_image_id_media_id_fk" FOREIGN KEY ("seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "home_page" ADD CONSTRAINT "home_page_seo_meta_image_id_media_id_fk" FOREIGN KEY ("seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "home_page" ADD CONSTRAINT "home_page_seo_og_image_id_media_id_fk" FOREIGN KEY ("seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "products_seo_seo_meta_image_idx" ON "products" USING btree ("seo_meta_image_id");
  CREATE INDEX "products_seo_seo_og_image_idx" ON "products" USING btree ("seo_og_image_id");
  CREATE INDEX "product_collections_seo_seo_meta_image_idx" ON "product_collections" USING btree ("seo_meta_image_id");
  CREATE INDEX "product_collections_seo_seo_og_image_idx" ON "product_collections" USING btree ("seo_og_image_id");
  CREATE INDEX "site_settings_seo_seo_og_image_idx" ON "site_settings" USING btree ("seo_og_image_id");
  CREATE INDEX "home_page_seo_seo_meta_image_idx" ON "home_page" USING btree ("seo_meta_image_id");
  CREATE INDEX "home_page_seo_seo_og_image_idx" ON "home_page" USING btree ("seo_og_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "products" DROP CONSTRAINT "products_seo_meta_image_id_media_id_fk";
  
  ALTER TABLE "products" DROP CONSTRAINT "products_seo_og_image_id_media_id_fk";
  
  ALTER TABLE "product_collections" DROP CONSTRAINT "product_collections_seo_meta_image_id_media_id_fk";
  
  ALTER TABLE "product_collections" DROP CONSTRAINT "product_collections_seo_og_image_id_media_id_fk";
  
  ALTER TABLE "site_settings" DROP CONSTRAINT "site_settings_seo_og_image_id_media_id_fk";
  
  ALTER TABLE "home_page" DROP CONSTRAINT "home_page_seo_meta_image_id_media_id_fk";
  
  ALTER TABLE "home_page" DROP CONSTRAINT "home_page_seo_og_image_id_media_id_fk";
  
  DROP INDEX "products_seo_seo_meta_image_idx";
  DROP INDEX "products_seo_seo_og_image_idx";
  DROP INDEX "product_collections_seo_seo_meta_image_idx";
  DROP INDEX "product_collections_seo_seo_og_image_idx";
  DROP INDEX "site_settings_seo_seo_og_image_idx";
  DROP INDEX "home_page_seo_seo_meta_image_idx";
  DROP INDEX "home_page_seo_seo_og_image_idx";
  ALTER TABLE "products" DROP COLUMN "seo_meta_title";
  ALTER TABLE "products" DROP COLUMN "seo_meta_description";
  ALTER TABLE "products" DROP COLUMN "seo_meta_image_id";
  ALTER TABLE "products" DROP COLUMN "seo_og_title";
  ALTER TABLE "products" DROP COLUMN "seo_og_description";
  ALTER TABLE "products" DROP COLUMN "seo_og_image_id";
  ALTER TABLE "product_collections" DROP COLUMN "seo_meta_title";
  ALTER TABLE "product_collections" DROP COLUMN "seo_meta_description";
  ALTER TABLE "product_collections" DROP COLUMN "seo_meta_image_id";
  ALTER TABLE "product_collections" DROP COLUMN "seo_og_title";
  ALTER TABLE "product_collections" DROP COLUMN "seo_og_description";
  ALTER TABLE "product_collections" DROP COLUMN "seo_og_image_id";
  ALTER TABLE "site_settings" DROP COLUMN "seo_og_image_id";
  ALTER TABLE "home_page" DROP COLUMN "seo_meta_title";
  ALTER TABLE "home_page" DROP COLUMN "seo_meta_description";
  ALTER TABLE "home_page" DROP COLUMN "seo_meta_image_id";
  ALTER TABLE "home_page" DROP COLUMN "seo_og_title";
  ALTER TABLE "home_page" DROP COLUMN "seo_og_description";
  ALTER TABLE "home_page" DROP COLUMN "seo_og_image_id";`)
}
