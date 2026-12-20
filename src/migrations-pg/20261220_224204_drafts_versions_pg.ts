import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum__products_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_product_collections_visibility" AS ENUM('draft', 'published', 'archived');
  CREATE TYPE "public"."enum__product_collections_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_site_settings_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__site_settings_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_home_page_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__home_page_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "_products_v_version_variants" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"hex" varchar,
  	"stock" numeric DEFAULT 0,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_products_v_version_details" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"value" varchar,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_products_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_slug" varchar,
  	"version_status" "enum__products_v_version_status" DEFAULT 'draft',
  	"version_colour" varchar,
  	"version_tagline" varchar,
  	"version_price" numeric,
  	"version_compare_at_price" numeric,
  	"version_stock" numeric DEFAULT 0,
  	"version_description" jsonb,
  	"version_seo_meta_title" varchar,
  	"version_seo_meta_description" varchar,
  	"version_seo_meta_image_id" integer,
  	"version_seo_og_title" varchar,
  	"version_seo_og_description" varchar,
  	"version_seo_og_image_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__products_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_products_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"product_collections_id" integer,
  	"media_id" integer
  );
  
  CREATE TABLE "_product_collections_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_title" varchar,
  	"version_slug" varchar,
  	"version_status" "enum_product_collections_visibility" DEFAULT 'draft',
  	"version_intro" varchar,
  	"version_image_id" integer,
  	"version_order" numeric DEFAULT 100,
  	"version_featured_on_home" boolean DEFAULT false,
  	"version_home_order" numeric DEFAULT 100,
  	"version_home_limit" numeric DEFAULT 4,
  	"version_seo_meta_title" varchar,
  	"version_seo_meta_description" varchar,
  	"version_seo_meta_image_id" integer,
  	"version_seo_og_title" varchar,
  	"version_seo_og_description" varchar,
  	"version_seo_og_image_id" integer,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "enum__product_collections_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_site_settings_v_version_header_nav_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"url" varchar,
  	"new_tab" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v_version_footer_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"url" varchar,
  	"new_tab" boolean DEFAULT false,
  	"_uuid" varchar
  );
  
  CREATE TABLE "_site_settings_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_brand_name" varchar DEFAULT 'SATSUKI',
  	"version_logo_id" integer,
  	"version_seo_title" varchar DEFAULT 'SATSUKI — Embroidered unstitched salwar suit sets',
  	"version_seo_description" varchar DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	"version_seo_og_image_id" integer,
  	"version_seo_shop_meta_title" varchar,
  	"version_seo_shop_meta_description" varchar,
  	"version_seo_shop_meta_image_id" integer,
  	"version_seo_shop_og_title" varchar,
  	"version_seo_shop_og_description" varchar,
  	"version_seo_shop_og_image_id" integer,
  	"version_seo_collections_meta_title" varchar,
  	"version_seo_collections_meta_description" varchar,
  	"version_seo_collections_meta_image_id" integer,
  	"version_seo_collections_og_title" varchar,
  	"version_seo_collections_og_description" varchar,
  	"version_seo_collections_og_image_id" integer,
  	"version_header_bag_label" varchar DEFAULT 'Bag',
  	"version_header_show_button" boolean DEFAULT true,
  	"version_header_button_label" varchar DEFAULT 'Instagram',
  	"version_header_button_url" varchar DEFAULT 'https://www.instagram.com/satsuki.co',
  	"version_header_button_new_tab" boolean DEFAULT true,
  	"version_footer_tagline" varchar DEFAULT 'Selected in Kerala',
  	"version_footer_copyright" varchar DEFAULT '© {year} Satsuki. All rights reserved.',
  	"version_custom_css" varchar,
  	"version_theme_paper" varchar DEFAULT '#f8f0e7',
  	"version_theme_band" varchar DEFAULT '#efe6db',
  	"version_theme_ink" varchar DEFAULT '#3f2a1c',
  	"version_theme_muted" varchar DEFAULT '#7b5e4d',
  	"version_theme_brand" varchar DEFAULT '#774b30',
  	"version_text_shop_title" varchar DEFAULT 'Collection One',
  	"version_text_shop_empty" varchar DEFAULT 'No pieces are available right now. Check back soon.',
  	"version_text_add_to_bag" varchar DEFAULT 'Add to bag',
  	"version_text_added_to_bag" varchar DEFAULT 'Added to bag',
  	"version_text_sold_out" varchar DEFAULT 'Sold out',
  	"version_text_in_stock" varchar DEFAULT 'In stock',
  	"version_text_low_stock" varchar DEFAULT 'Only {n} left',
  	"version_text_product_note" varchar DEFAULT 'Unstitched, ready to be tailored',
  	"version_text_bag_link" varchar DEFAULT 'View bag and checkout',
  	"version_text_colour_label" varchar DEFAULT 'Colour',
  	"version_text_enlarge_image" varchar DEFAULT 'Enlarge image',
  	"version_text_close_image" varchar DEFAULT 'Close',
  	"version_text_previous_image" varchar DEFAULT 'Previous photo',
  	"version_text_next_image" varchar DEFAULT 'Next photo',
  	"version_text_cart_title" varchar DEFAULT 'Your bag',
  	"version_text_cart_empty" varchar DEFAULT 'Your bag is empty.',
  	"version_text_cart_empty_button" varchar DEFAULT 'Browse the collection',
  	"version_text_subtotal_label" varchar DEFAULT 'Subtotal',
  	"version_text_shipping_note" varchar DEFAULT 'Review your order total before paying at checkout.',
  	"version_text_checkout_button" varchar DEFAULT 'Checkout',
  	"version_text_checkout_busy" varchar DEFAULT 'Redirecting to payment',
  	"version_text_remove_label" varchar DEFAULT 'Remove',
  	"version_text_cart_account_opt_in_label" varchar DEFAULT 'Create an account for faster access to your orders',
  	"version_text_cart_account_opt_in_description" varchar DEFAULT 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.',
  	"version_text_subscribe_joining" varchar DEFAULT 'Joining',
  	"version_text_subscribe_success" varchar DEFAULT 'Thank you. We''ll email you about new pieces and restocks.',
  	"version_text_subscribe_invalid" varchar DEFAULT 'Enter a valid email address and try again.',
  	"version_text_subscribe_error" varchar DEFAULT 'Something went wrong. Please try again.',
  	"version__status" "enum__site_settings_v_version_status" DEFAULT 'draft',
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_home_page_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"version_hero_image_id" integer,
  	"version_hero_eyebrow" varchar DEFAULT '',
  	"version_hero_heading" varchar DEFAULT 'Collection One',
  	"version_hero_subheading" varchar DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	"version_hero_button_label" varchar DEFAULT 'Explore',
  	"version_hero_button_url" varchar DEFAULT '/shop',
  	"version_products_title" varchar DEFAULT 'The Pieces',
  	"version_products_show_count" boolean DEFAULT true,
  	"version_products_count_label" varchar DEFAULT 'styles',
  	"version_products_limit" numeric DEFAULT 8,
  	"version_seo_meta_title" varchar,
  	"version_seo_meta_description" varchar,
  	"version_seo_meta_image_id" integer,
  	"version_seo_og_title" varchar,
  	"version_seo_og_description" varchar,
  	"version_seo_og_image_id" integer,
  	"version_notify_show" boolean DEFAULT true,
  	"version_notify_heading" varchar DEFAULT 'New pieces and restocks',
  	"version_notify_body" varchar DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	"version_notify_placeholder" varchar DEFAULT 'Your email address',
  	"version_notify_button_label" varchar DEFAULT 'Join',
  	"version__status" "enum__home_page_v_version_status" DEFAULT 'draft',
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "_home_page_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"products_id" integer
  );
  
  ALTER TABLE "products_variants" ALTER COLUMN "name" DROP NOT NULL;
  ALTER TABLE "products_variants" ALTER COLUMN "hex" DROP NOT NULL;
  ALTER TABLE "products_variants" ALTER COLUMN "stock" DROP NOT NULL;
  ALTER TABLE "products_details" ALTER COLUMN "label" DROP NOT NULL;
  ALTER TABLE "products_details" ALTER COLUMN "value" DROP NOT NULL;
  ALTER TABLE "products" ALTER COLUMN "title" DROP NOT NULL;
  ALTER TABLE "products" ALTER COLUMN "price" DROP NOT NULL;
  ALTER TABLE "product_collections" ALTER COLUMN "title" DROP NOT NULL;
  ALTER TABLE "product_collections" ALTER COLUMN "status" DROP DEFAULT;
  ALTER TABLE "product_collections" ALTER COLUMN "status" SET DATA TYPE "public"."enum_product_collections_visibility" USING "status"::text::"public"."enum_product_collections_visibility";
  ALTER TABLE "product_collections" ALTER COLUMN "status" SET DEFAULT 'draft';
  DROP TYPE "public"."enum_product_collections_status";
  CREATE TYPE "public"."enum_product_collections_status" AS ENUM('draft', 'published');
  ALTER TABLE "site_settings_header_nav_links" ALTER COLUMN "label" DROP NOT NULL;
  ALTER TABLE "site_settings_header_nav_links" ALTER COLUMN "url" DROP NOT NULL;
  ALTER TABLE "site_settings_footer_links" ALTER COLUMN "label" DROP NOT NULL;
  ALTER TABLE "site_settings_footer_links" ALTER COLUMN "url" DROP NOT NULL;
  ALTER TABLE "products" ADD COLUMN "_status" "enum_products_status" DEFAULT 'draft';
  ALTER TABLE "product_collections" ADD COLUMN "_status" "enum_product_collections_status" DEFAULT 'draft';
  ALTER TABLE "site_settings" ADD COLUMN "_status" "enum_site_settings_status" DEFAULT 'draft';
  ALTER TABLE "home_page" ADD COLUMN "_status" "enum_home_page_status" DEFAULT 'draft';
  UPDATE "products" SET "_status" = (CASE WHEN "status"::text = 'published' THEN 'published' ELSE 'draft' END)::"enum_products_status";
  UPDATE "product_collections" SET "_status" = (CASE WHEN "status"::text = 'published' THEN 'published' ELSE 'draft' END)::"enum_product_collections_status";
  UPDATE "site_settings" SET "_status" = 'published';
  UPDATE "home_page" SET "_status" = 'published';
  ALTER TABLE "_products_v_version_variants" ADD CONSTRAINT "_products_v_version_variants_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v_version_details" ADD CONSTRAINT "_products_v_version_details_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v" ADD CONSTRAINT "_products_v_parent_id_products_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v" ADD CONSTRAINT "_products_v_version_seo_meta_image_id_media_id_fk" FOREIGN KEY ("version_seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v" ADD CONSTRAINT "_products_v_version_seo_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_products_v_rels" ADD CONSTRAINT "_products_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v_rels" ADD CONSTRAINT "_products_v_rels_product_collections_fk" FOREIGN KEY ("product_collections_id") REFERENCES "public"."product_collections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_products_v_rels" ADD CONSTRAINT "_products_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_product_collections_v" ADD CONSTRAINT "_product_collections_v_parent_id_product_collections_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."product_collections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_product_collections_v" ADD CONSTRAINT "_product_collections_v_version_image_id_media_id_fk" FOREIGN KEY ("version_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_product_collections_v" ADD CONSTRAINT "_product_collections_v_version_seo_meta_image_id_media_id_fk" FOREIGN KEY ("version_seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_product_collections_v" ADD CONSTRAINT "_product_collections_v_version_seo_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_header_nav_links" ADD CONSTRAINT "_site_settings_v_version_header_nav_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v_version_footer_links" ADD CONSTRAINT "_site_settings_v_version_footer_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_site_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_logo_id_media_id_fk" FOREIGN KEY ("version_logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_seo_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_seo_shop_meta_image_id_media_id_fk" FOREIGN KEY ("version_seo_shop_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_seo_shop_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_shop_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_seo_collections_meta_image_id_media_id_fk" FOREIGN KEY ("version_seo_collections_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_site_settings_v" ADD CONSTRAINT "_site_settings_v_version_seo_collections_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_collections_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_home_page_v" ADD CONSTRAINT "_home_page_v_version_hero_image_id_media_id_fk" FOREIGN KEY ("version_hero_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_home_page_v" ADD CONSTRAINT "_home_page_v_version_seo_meta_image_id_media_id_fk" FOREIGN KEY ("version_seo_meta_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_home_page_v" ADD CONSTRAINT "_home_page_v_version_seo_og_image_id_media_id_fk" FOREIGN KEY ("version_seo_og_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_home_page_v_rels" ADD CONSTRAINT "_home_page_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_home_page_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_home_page_v_rels" ADD CONSTRAINT "_home_page_v_rels_products_fk" FOREIGN KEY ("products_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "_products_v_version_variants_order_idx" ON "_products_v_version_variants" USING btree ("_order");
  CREATE INDEX "_products_v_version_variants_parent_id_idx" ON "_products_v_version_variants" USING btree ("_parent_id");
  CREATE INDEX "_products_v_version_details_order_idx" ON "_products_v_version_details" USING btree ("_order");
  CREATE INDEX "_products_v_version_details_parent_id_idx" ON "_products_v_version_details" USING btree ("_parent_id");
  CREATE INDEX "_products_v_parent_idx" ON "_products_v" USING btree ("parent_id");
  CREATE INDEX "_products_v_version_version_slug_idx" ON "_products_v" USING btree ("version_slug");
  CREATE INDEX "_products_v_version_seo_version_seo_meta_image_idx" ON "_products_v" USING btree ("version_seo_meta_image_id");
  CREATE INDEX "_products_v_version_seo_version_seo_og_image_idx" ON "_products_v" USING btree ("version_seo_og_image_id");
  CREATE INDEX "_products_v_version_version_updated_at_idx" ON "_products_v" USING btree ("version_updated_at");
  CREATE INDEX "_products_v_version_version_created_at_idx" ON "_products_v" USING btree ("version_created_at");
  CREATE INDEX "_products_v_version_version__status_idx" ON "_products_v" USING btree ("version__status");
  CREATE INDEX "_products_v_created_at_idx" ON "_products_v" USING btree ("created_at");
  CREATE INDEX "_products_v_updated_at_idx" ON "_products_v" USING btree ("updated_at");
  CREATE INDEX "_products_v_latest_idx" ON "_products_v" USING btree ("latest");
  CREATE INDEX "_products_v_rels_order_idx" ON "_products_v_rels" USING btree ("order");
  CREATE INDEX "_products_v_rels_parent_idx" ON "_products_v_rels" USING btree ("parent_id");
  CREATE INDEX "_products_v_rels_path_idx" ON "_products_v_rels" USING btree ("path");
  CREATE INDEX "_products_v_rels_product_collections_id_idx" ON "_products_v_rels" USING btree ("product_collections_id");
  CREATE INDEX "_products_v_rels_media_id_idx" ON "_products_v_rels" USING btree ("media_id");
  CREATE INDEX "_product_collections_v_parent_idx" ON "_product_collections_v" USING btree ("parent_id");
  CREATE INDEX "_product_collections_v_version_version_slug_idx" ON "_product_collections_v" USING btree ("version_slug");
  CREATE INDEX "_product_collections_v_version_version_status_idx" ON "_product_collections_v" USING btree ("version_status");
  CREATE INDEX "_product_collections_v_version_version_image_idx" ON "_product_collections_v" USING btree ("version_image_id");
  CREATE INDEX "_product_collections_v_version_seo_version_seo_meta_imag_idx" ON "_product_collections_v" USING btree ("version_seo_meta_image_id");
  CREATE INDEX "_product_collections_v_version_seo_version_seo_og_image_idx" ON "_product_collections_v" USING btree ("version_seo_og_image_id");
  CREATE INDEX "_product_collections_v_version_version_updated_at_idx" ON "_product_collections_v" USING btree ("version_updated_at");
  CREATE INDEX "_product_collections_v_version_version_created_at_idx" ON "_product_collections_v" USING btree ("version_created_at");
  CREATE INDEX "_product_collections_v_version_version__status_idx" ON "_product_collections_v" USING btree ("version__status");
  CREATE INDEX "_product_collections_v_created_at_idx" ON "_product_collections_v" USING btree ("created_at");
  CREATE INDEX "_product_collections_v_updated_at_idx" ON "_product_collections_v" USING btree ("updated_at");
  CREATE INDEX "_product_collections_v_latest_idx" ON "_product_collections_v" USING btree ("latest");
  CREATE INDEX "_site_settings_v_version_header_nav_links_order_idx" ON "_site_settings_v_version_header_nav_links" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_header_nav_links_parent_id_idx" ON "_site_settings_v_version_header_nav_links" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_footer_links_order_idx" ON "_site_settings_v_version_footer_links" USING btree ("_order");
  CREATE INDEX "_site_settings_v_version_footer_links_parent_id_idx" ON "_site_settings_v_version_footer_links" USING btree ("_parent_id");
  CREATE INDEX "_site_settings_v_version_version_logo_idx" ON "_site_settings_v" USING btree ("version_logo_id");
  CREATE INDEX "_site_settings_v_version_seo_version_seo_og_image_idx" ON "_site_settings_v" USING btree ("version_seo_og_image_id");
  CREATE INDEX "_site_settings_v_version_seo_shop_version_seo_shop_meta__idx" ON "_site_settings_v" USING btree ("version_seo_shop_meta_image_id");
  CREATE INDEX "_site_settings_v_version_seo_shop_version_seo_shop_og_im_idx" ON "_site_settings_v" USING btree ("version_seo_shop_og_image_id");
  CREATE INDEX "_site_settings_v_version_seo_collections_version_seo_col_idx" ON "_site_settings_v" USING btree ("version_seo_collections_meta_image_id");
  CREATE INDEX "_site_settings_v_version_seo_collections_version_seo_c_1_idx" ON "_site_settings_v" USING btree ("version_seo_collections_og_image_id");
  CREATE INDEX "_site_settings_v_version_version__status_idx" ON "_site_settings_v" USING btree ("version__status");
  CREATE INDEX "_site_settings_v_created_at_idx" ON "_site_settings_v" USING btree ("created_at");
  CREATE INDEX "_site_settings_v_updated_at_idx" ON "_site_settings_v" USING btree ("updated_at");
  CREATE INDEX "_site_settings_v_latest_idx" ON "_site_settings_v" USING btree ("latest");
  CREATE INDEX "_home_page_v_version_hero_version_hero_image_idx" ON "_home_page_v" USING btree ("version_hero_image_id");
  CREATE INDEX "_home_page_v_version_seo_version_seo_meta_image_idx" ON "_home_page_v" USING btree ("version_seo_meta_image_id");
  CREATE INDEX "_home_page_v_version_seo_version_seo_og_image_idx" ON "_home_page_v" USING btree ("version_seo_og_image_id");
  CREATE INDEX "_home_page_v_version_version__status_idx" ON "_home_page_v" USING btree ("version__status");
  CREATE INDEX "_home_page_v_created_at_idx" ON "_home_page_v" USING btree ("created_at");
  CREATE INDEX "_home_page_v_updated_at_idx" ON "_home_page_v" USING btree ("updated_at");
  CREATE INDEX "_home_page_v_latest_idx" ON "_home_page_v" USING btree ("latest");
  CREATE INDEX "_home_page_v_rels_order_idx" ON "_home_page_v_rels" USING btree ("order");
  CREATE INDEX "_home_page_v_rels_parent_idx" ON "_home_page_v_rels" USING btree ("parent_id");
  CREATE INDEX "_home_page_v_rels_path_idx" ON "_home_page_v_rels" USING btree ("path");
  CREATE INDEX "_home_page_v_rels_products_id_idx" ON "_home_page_v_rels" USING btree ("products_id");
  CREATE INDEX "products__status_idx" ON "products" USING btree ("_status");
  CREATE INDEX "product_collections__status_idx" ON "product_collections" USING btree ("_status");
  CREATE INDEX "site_settings__status_idx" ON "site_settings" USING btree ("_status");
  CREATE INDEX "home_page__status_idx" ON "home_page" USING btree ("_status");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "product_collections" DROP COLUMN "_status";
  DROP TYPE "public"."enum_product_collections_status";
  CREATE TYPE "public"."enum_product_collections_status" AS ENUM('draft', 'published', 'archived');
  ALTER TABLE "_products_v_version_variants" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_products_v_version_details" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_products_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_products_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_product_collections_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_header_nav_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v_version_footer_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_site_settings_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_home_page_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_home_page_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "_products_v_version_variants" CASCADE;
  DROP TABLE "_products_v_version_details" CASCADE;
  DROP TABLE "_products_v" CASCADE;
  DROP TABLE "_products_v_rels" CASCADE;
  DROP TABLE "_product_collections_v" CASCADE;
  DROP TABLE "_site_settings_v_version_header_nav_links" CASCADE;
  DROP TABLE "_site_settings_v_version_footer_links" CASCADE;
  DROP TABLE "_site_settings_v" CASCADE;
  DROP TABLE "_home_page_v" CASCADE;
  DROP TABLE "_home_page_v_rels" CASCADE;
  DROP INDEX "products__status_idx";
  DROP INDEX "site_settings__status_idx";
  DROP INDEX "home_page__status_idx";
  ALTER TABLE "products_variants" ALTER COLUMN "name" SET NOT NULL;
  ALTER TABLE "products_variants" ALTER COLUMN "hex" SET NOT NULL;
  ALTER TABLE "products_variants" ALTER COLUMN "stock" SET NOT NULL;
  ALTER TABLE "products_details" ALTER COLUMN "label" SET NOT NULL;
  ALTER TABLE "products_details" ALTER COLUMN "value" SET NOT NULL;
  ALTER TABLE "products" ALTER COLUMN "title" SET NOT NULL;
  ALTER TABLE "products" ALTER COLUMN "price" SET NOT NULL;
  ALTER TABLE "product_collections" ALTER COLUMN "title" SET NOT NULL;
  ALTER TABLE "product_collections" ALTER COLUMN "status" DROP DEFAULT;
  ALTER TABLE "product_collections" ALTER COLUMN "status" SET DATA TYPE "public"."enum_product_collections_status" USING "status"::text::"public"."enum_product_collections_status";
  ALTER TABLE "product_collections" ALTER COLUMN "status" SET DEFAULT 'draft';
  ALTER TABLE "site_settings_header_nav_links" ALTER COLUMN "label" SET NOT NULL;
  ALTER TABLE "site_settings_header_nav_links" ALTER COLUMN "url" SET NOT NULL;
  ALTER TABLE "site_settings_footer_links" ALTER COLUMN "label" SET NOT NULL;
  ALTER TABLE "site_settings_footer_links" ALTER COLUMN "url" SET NOT NULL;
  ALTER TABLE "products" DROP COLUMN "_status";
  ALTER TABLE "site_settings" DROP COLUMN "_status";
  ALTER TABLE "home_page" DROP COLUMN "_status";
  DROP TYPE "public"."enum__products_v_version_status";
  DROP TYPE "public"."enum_product_collections_visibility";
  DROP TYPE "public"."enum__product_collections_v_version_status";
  DROP TYPE "public"."enum_site_settings_status";
  DROP TYPE "public"."enum__site_settings_v_version_status";
  DROP TYPE "public"."enum_home_page_status";
  DROP TYPE "public"."enum__home_page_v_version_status";`)
}
