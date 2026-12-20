import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // SQLite rebuilds a table to relax NOT NULL, and dropping the old `products` table CASCADES into its child tables
  // (`PRAGMA foreign_keys=OFF` does nothing inside a transaction). Keep the rows that would be lost and put them back at the end.
  for (const t of ['products_variants', 'products_details', 'products_rels', 'home_page_rels']) {
    await db.run(sql.raw(`CREATE TABLE \`_keep_${t}\` AS SELECT * FROM \`${t}\``))
  }
  await db.run(sql`CREATE TABLE \`_keep_orders_items\` AS SELECT id, product_id FROM \`orders_items\``)
  await db.run(sql`CREATE TABLE \`_products_v_version_variants\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`hex\` text,
  	\`stock\` numeric DEFAULT 0,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_variants_order_idx\` ON \`_products_v_version_variants\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_variants_parent_id_idx\` ON \`_products_v_version_variants\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_details\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`value\` text,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_details_order_idx\` ON \`_products_v_version_details\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_details_parent_id_idx\` ON \`_products_v_version_details\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`parent_id\` integer,
  	\`version_title\` text,
  	\`version_slug\` text,
  	\`version_status\` text DEFAULT 'draft',
  	\`version_colour\` text,
  	\`version_tagline\` text,
  	\`version_price\` numeric,
  	\`version_compare_at_price\` numeric,
  	\`version_stock\` numeric DEFAULT 0,
  	\`version_description\` text,
  	\`version_seo_meta_title\` text,
  	\`version_seo_meta_description\` text,
  	\`version_seo_meta_image_id\` integer,
  	\`version_seo_og_title\` text,
  	\`version_seo_og_description\` text,
  	\`version_seo_og_image_id\` integer,
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`version__status\` text DEFAULT 'draft',
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_parent_idx\` ON \`_products_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_slug_idx\` ON \`_products_v\` (\`version_slug\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_seo_version_seo_meta_image_idx\` ON \`_products_v\` (\`version_seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_seo_version_seo_og_image_idx\` ON \`_products_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_updated_at_idx\` ON \`_products_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_created_at_idx\` ON \`_products_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version__status_idx\` ON \`_products_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_created_at_idx\` ON \`_products_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_updated_at_idx\` ON \`_products_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_latest_idx\` ON \`_products_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`product_collections_id\` integer,
  	\`media_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`product_collections_id\`) REFERENCES \`product_collections\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_rels_order_idx\` ON \`_products_v_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_rels_parent_idx\` ON \`_products_v_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_rels_path_idx\` ON \`_products_v_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_rels_product_collections_id_idx\` ON \`_products_v_rels\` (\`product_collections_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_rels_media_id_idx\` ON \`_products_v_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE TABLE \`_product_collections_v\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`parent_id\` integer,
  	\`version_title\` text,
  	\`version_slug\` text,
  	\`version_status\` text DEFAULT 'draft',
  	\`version_intro\` text,
  	\`version_image_id\` integer,
  	\`version_order\` numeric DEFAULT 100,
  	\`version_featured_on_home\` integer DEFAULT false,
  	\`version_home_order\` numeric DEFAULT 100,
  	\`version_home_limit\` numeric DEFAULT 4,
  	\`version_seo_meta_title\` text,
  	\`version_seo_meta_description\` text,
  	\`version_seo_meta_image_id\` integer,
  	\`version_seo_og_title\` text,
  	\`version_seo_og_description\` text,
  	\`version_seo_og_image_id\` integer,
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`version__status\` text DEFAULT 'draft',
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`product_collections\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_product_collections_v_parent_idx\` ON \`_product_collections_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version_slug_idx\` ON \`_product_collections_v\` (\`version_slug\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version_status_idx\` ON \`_product_collections_v\` (\`version_status\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version_image_idx\` ON \`_product_collections_v\` (\`version_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_seo_version_seo_meta_imag_idx\` ON \`_product_collections_v\` (\`version_seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_seo_version_seo_og_image_idx\` ON \`_product_collections_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version_updated_at_idx\` ON \`_product_collections_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version_created_at_idx\` ON \`_product_collections_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_version_version__status_idx\` ON \`_product_collections_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_created_at_idx\` ON \`_product_collections_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_updated_at_idx\` ON \`_product_collections_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_product_collections_v_latest_idx\` ON \`_product_collections_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_site_settings_v_version_header_nav_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`url\` text,
  	\`new_tab\` integer DEFAULT false,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_site_settings_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_header_nav_links_order_idx\` ON \`_site_settings_v_version_header_nav_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_header_nav_links_parent_id_idx\` ON \`_site_settings_v_version_header_nav_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_site_settings_v_version_footer_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`url\` text,
  	\`new_tab\` integer DEFAULT false,
  	\`_uuid\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`_site_settings_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_footer_links_order_idx\` ON \`_site_settings_v_version_footer_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_footer_links_parent_id_idx\` ON \`_site_settings_v_version_footer_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_site_settings_v\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`version_brand_name\` text DEFAULT 'SATSUKI',
  	\`version_logo_id\` integer,
  	\`version_seo_title\` text DEFAULT 'SATSUKI — Embroidered unstitched salwar suit sets',
  	\`version_seo_description\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`version_seo_og_image_id\` integer,
  	\`version_seo_shop_meta_title\` text,
  	\`version_seo_shop_meta_description\` text,
  	\`version_seo_shop_meta_image_id\` integer,
  	\`version_seo_shop_og_title\` text,
  	\`version_seo_shop_og_description\` text,
  	\`version_seo_shop_og_image_id\` integer,
  	\`version_seo_collections_meta_title\` text,
  	\`version_seo_collections_meta_description\` text,
  	\`version_seo_collections_meta_image_id\` integer,
  	\`version_seo_collections_og_title\` text,
  	\`version_seo_collections_og_description\` text,
  	\`version_seo_collections_og_image_id\` integer,
  	\`version_header_bag_label\` text DEFAULT 'Bag',
  	\`version_header_show_button\` integer DEFAULT true,
  	\`version_header_button_label\` text DEFAULT 'Instagram',
  	\`version_header_button_url\` text DEFAULT 'https://www.instagram.com/satsuki.co',
  	\`version_header_button_new_tab\` integer DEFAULT true,
  	\`version_footer_tagline\` text DEFAULT 'Selected in Kerala',
  	\`version_footer_copyright\` text DEFAULT '© {year} Satsuki. All rights reserved.',
  	\`version_custom_css\` text,
  	\`version_theme_paper\` text DEFAULT '#f8f0e7',
  	\`version_theme_band\` text DEFAULT '#efe6db',
  	\`version_theme_ink\` text DEFAULT '#3f2a1c',
  	\`version_theme_muted\` text DEFAULT '#7b5e4d',
  	\`version_theme_brand\` text DEFAULT '#774b30',
  	\`version_text_shop_title\` text DEFAULT 'Collection One',
  	\`version_text_shop_empty\` text DEFAULT 'No pieces are available right now. Check back soon.',
  	\`version_text_add_to_bag\` text DEFAULT 'Add to bag',
  	\`version_text_added_to_bag\` text DEFAULT 'Added to bag',
  	\`version_text_sold_out\` text DEFAULT 'Sold out',
  	\`version_text_in_stock\` text DEFAULT 'In stock',
  	\`version_text_low_stock\` text DEFAULT 'Only {n} left',
  	\`version_text_product_note\` text DEFAULT 'Unstitched, ready to be tailored',
  	\`version_text_bag_link\` text DEFAULT 'View bag and checkout',
  	\`version_text_colour_label\` text DEFAULT 'Colour',
  	\`version_text_enlarge_image\` text DEFAULT 'Enlarge image',
  	\`version_text_close_image\` text DEFAULT 'Close',
  	\`version_text_previous_image\` text DEFAULT 'Previous photo',
  	\`version_text_next_image\` text DEFAULT 'Next photo',
  	\`version_text_cart_title\` text DEFAULT 'Your bag',
  	\`version_text_cart_empty\` text DEFAULT 'Your bag is empty.',
  	\`version_text_cart_empty_button\` text DEFAULT 'Browse the collection',
  	\`version_text_subtotal_label\` text DEFAULT 'Subtotal',
  	\`version_text_shipping_note\` text DEFAULT 'Review your order total before paying at checkout.',
  	\`version_text_checkout_button\` text DEFAULT 'Checkout',
  	\`version_text_checkout_busy\` text DEFAULT 'Redirecting to payment',
  	\`version_text_remove_label\` text DEFAULT 'Remove',
  	\`version_text_cart_account_opt_in_label\` text DEFAULT 'Create an account for faster access to your orders',
  	\`version_text_cart_account_opt_in_description\` text DEFAULT 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.',
  	\`version_text_subscribe_joining\` text DEFAULT 'Joining',
  	\`version_text_subscribe_success\` text DEFAULT 'Thank you. We''ll email you about new pieces and restocks.',
  	\`version_text_subscribe_invalid\` text DEFAULT 'Enter a valid email address and try again.',
  	\`version_text_subscribe_error\` text DEFAULT 'Something went wrong. Please try again.',
  	\`version__status\` text DEFAULT 'draft',
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	FOREIGN KEY (\`version_logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_shop_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_shop_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_collections_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_collections_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_version_logo_idx\` ON \`_site_settings_v\` (\`version_logo_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_seo_version_seo_og_image_idx\` ON \`_site_settings_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_seo_shop_version_seo_shop_meta__idx\` ON \`_site_settings_v\` (\`version_seo_shop_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_seo_shop_version_seo_shop_og_im_idx\` ON \`_site_settings_v\` (\`version_seo_shop_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_seo_collections_version_seo_col_idx\` ON \`_site_settings_v\` (\`version_seo_collections_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_seo_collections_version_seo_c_1_idx\` ON \`_site_settings_v\` (\`version_seo_collections_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_version_version__status_idx\` ON \`_site_settings_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_created_at_idx\` ON \`_site_settings_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_updated_at_idx\` ON \`_site_settings_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_site_settings_v_latest_idx\` ON \`_site_settings_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_home_page_v\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`version_hero_image_id\` integer,
  	\`version_hero_eyebrow\` text DEFAULT '',
  	\`version_hero_heading\` text DEFAULT 'Collection One',
  	\`version_hero_subheading\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`version_hero_button_label\` text DEFAULT 'Explore',
  	\`version_hero_button_url\` text DEFAULT '/shop',
  	\`version_products_title\` text DEFAULT 'The Pieces',
  	\`version_products_show_count\` integer DEFAULT true,
  	\`version_products_count_label\` text DEFAULT 'styles',
  	\`version_products_limit\` numeric DEFAULT 8,
  	\`version_seo_meta_title\` text,
  	\`version_seo_meta_description\` text,
  	\`version_seo_meta_image_id\` integer,
  	\`version_seo_og_title\` text,
  	\`version_seo_og_description\` text,
  	\`version_seo_og_image_id\` integer,
  	\`version_notify_show\` integer DEFAULT true,
  	\`version_notify_heading\` text DEFAULT 'New pieces and restocks',
  	\`version_notify_body\` text DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	\`version_notify_placeholder\` text DEFAULT 'Your email address',
  	\`version_notify_button_label\` text DEFAULT 'Join',
  	\`version__status\` text DEFAULT 'draft',
  	\`version_updated_at\` text,
  	\`version_created_at\` text,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`latest\` integer,
  	FOREIGN KEY (\`version_hero_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_home_page_v_version_hero_version_hero_image_idx\` ON \`_home_page_v\` (\`version_hero_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_version_seo_version_seo_meta_image_idx\` ON \`_home_page_v\` (\`version_seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_version_seo_version_seo_og_image_idx\` ON \`_home_page_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_version_version__status_idx\` ON \`_home_page_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_created_at_idx\` ON \`_home_page_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_updated_at_idx\` ON \`_home_page_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_latest_idx\` ON \`_home_page_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_home_page_v_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`products_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`_home_page_v\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_home_page_v_rels_order_idx\` ON \`_home_page_v_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_rels_parent_idx\` ON \`_home_page_v_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_rels_path_idx\` ON \`_home_page_v_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`_home_page_v_rels_products_id_idx\` ON \`_home_page_v_rels\` (\`products_id\`);`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_products_variants\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`hex\` text,
  	\`stock\` numeric DEFAULT 0,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products_variants\`("_order", "_parent_id", "id", "name", "hex", "stock") SELECT "_order", "_parent_id", "id", "name", "hex", "stock" FROM \`products_variants\`;`)
  await db.run(sql`DROP TABLE \`products_variants\`;`)
  await db.run(sql`ALTER TABLE \`__new_products_variants\` RENAME TO \`products_variants\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`products_variants_order_idx\` ON \`products_variants\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_variants_parent_id_idx\` ON \`products_variants\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_products_details\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`value\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products_details\`("_order", "_parent_id", "id", "label", "value") SELECT "_order", "_parent_id", "id", "label", "value" FROM \`products_details\`;`)
  await db.run(sql`DROP TABLE \`products_details\`;`)
  await db.run(sql`ALTER TABLE \`__new_products_details\` RENAME TO \`products_details\`;`)
  await db.run(sql`CREATE INDEX \`products_details_order_idx\` ON \`products_details\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_details_parent_id_idx\` ON \`products_details\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_products\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text,
  	\`slug\` text,
  	\`status\` text DEFAULT 'draft',
  	\`colour\` text,
  	\`tagline\` text,
  	\`price\` numeric,
  	\`compare_at_price\` numeric,
  	\`stock\` numeric DEFAULT 0,
  	\`description\` text,
  	\`seo_meta_title\` text,
  	\`seo_meta_description\` text,
  	\`seo_meta_image_id\` integer,
  	\`seo_og_title\` text,
  	\`seo_og_description\` text,
  	\`seo_og_image_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`_status\` text DEFAULT 'draft',
  	FOREIGN KEY (\`seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products\`("id", "title", "slug", "status", "colour", "tagline", "price", "compare_at_price", "stock", "description", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at") SELECT "id", "title", "slug", "status", "colour", "tagline", "price", "compare_at_price", "stock", "description", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at" FROM \`products\`;`)
  await db.run(sql`DROP TABLE \`products\`;`)
  await db.run(sql`ALTER TABLE \`__new_products\` RENAME TO \`products\`;`)
  await db.run(sql`CREATE UNIQUE INDEX \`products_slug_idx\` ON \`products\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`products_seo_seo_meta_image_idx\` ON \`products\` (\`seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_seo_seo_og_image_idx\` ON \`products\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_updated_at_idx\` ON \`products\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`products_created_at_idx\` ON \`products\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`products__status_idx\` ON \`products\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`__new_product_collections\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text,
  	\`slug\` text,
  	\`status\` text DEFAULT 'draft',
  	\`intro\` text,
  	\`image_id\` integer,
  	\`order\` numeric DEFAULT 100,
  	\`featured_on_home\` integer DEFAULT false,
  	\`home_order\` numeric DEFAULT 100,
  	\`home_limit\` numeric DEFAULT 4,
  	\`seo_meta_title\` text,
  	\`seo_meta_description\` text,
  	\`seo_meta_image_id\` integer,
  	\`seo_og_title\` text,
  	\`seo_og_description\` text,
  	\`seo_og_image_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`_status\` text DEFAULT 'draft',
  	FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_product_collections\`("id", "title", "slug", "status", "intro", "image_id", "order", "featured_on_home", "home_order", "home_limit", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at") SELECT "id", "title", "slug", "status", "intro", "image_id", "order", "featured_on_home", "home_order", "home_limit", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at" FROM \`product_collections\`;`)
  await db.run(sql`DROP TABLE \`product_collections\`;`)
  await db.run(sql`ALTER TABLE \`__new_product_collections\` RENAME TO \`product_collections\`;`)
  await db.run(sql`CREATE UNIQUE INDEX \`product_collections_slug_idx\` ON \`product_collections\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_status_idx\` ON \`product_collections\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_image_idx\` ON \`product_collections\` (\`image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_seo_seo_meta_image_idx\` ON \`product_collections\` (\`seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_seo_seo_og_image_idx\` ON \`product_collections\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_updated_at_idx\` ON \`product_collections\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_created_at_idx\` ON \`product_collections\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`product_collections__status_idx\` ON \`product_collections\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`__new_site_settings_header_nav_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`url\` text,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings_header_nav_links\`("_order", "_parent_id", "id", "label", "url", "new_tab") SELECT "_order", "_parent_id", "id", "label", "url", "new_tab" FROM \`site_settings_header_nav_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings_header_nav_links\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings_header_nav_links\` RENAME TO \`site_settings_header_nav_links\`;`)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_order_idx\` ON \`site_settings_header_nav_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_parent_id_idx\` ON \`site_settings_header_nav_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_site_settings_footer_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text,
  	\`url\` text,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings_footer_links\`("_order", "_parent_id", "id", "label", "url", "new_tab") SELECT "_order", "_parent_id", "id", "label", "url", "new_tab" FROM \`site_settings_footer_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings_footer_links\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings_footer_links\` RENAME TO \`site_settings_footer_links\`;`)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_order_idx\` ON \`site_settings_footer_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_parent_id_idx\` ON \`site_settings_footer_links\` (\`_parent_id\`);`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`_status\` text DEFAULT 'draft';`)
  await db.run(sql`CREATE INDEX \`site_settings__status_idx\` ON \`site_settings\` (\`_status\`);`)
  await db.run(sql`ALTER TABLE \`home_page\` ADD \`_status\` text DEFAULT 'draft';`)
  await db.run(sql`UPDATE \`products\` SET \`_status\` = CASE WHEN \`status\` = 'published' THEN 'published' ELSE 'draft' END;`)
  await db.run(sql`UPDATE \`product_collections\` SET \`_status\` = CASE WHEN \`status\` = 'published' THEN 'published' ELSE 'draft' END;`)
  await db.run(sql`UPDATE \`site_settings\` SET \`_status\` = 'published';`)
  await db.run(sql`UPDATE \`home_page\` SET \`_status\` = 'published';`)
  await db.run(sql`CREATE INDEX \`home_page__status_idx\` ON \`home_page\` (\`_status\`);`)
  for (const t of ['products_variants', 'products_details', 'products_rels', 'home_page_rels']) {
    await db.run(sql.raw(`DELETE FROM \`${t}\``))
    await db.run(sql.raw(`INSERT INTO \`${t}\` SELECT * FROM \`_keep_${t}\``))
    await db.run(sql.raw(`DROP TABLE \`_keep_${t}\``))
  }
  await db.run(sql`UPDATE \`orders_items\` SET \`product_id\` = (SELECT k.product_id FROM \`_keep_orders_items\` k WHERE k.id = \`orders_items\`.id) WHERE \`product_id\` IS NULL;`)
  await db.run(sql`DROP TABLE \`_keep_orders_items\`;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`_products_v_version_variants\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_details\`;`)
  await db.run(sql`DROP TABLE \`_products_v\`;`)
  await db.run(sql`DROP TABLE \`_products_v_rels\`;`)
  await db.run(sql`DROP TABLE \`_product_collections_v\`;`)
  await db.run(sql`DROP TABLE \`_site_settings_v_version_header_nav_links\`;`)
  await db.run(sql`DROP TABLE \`_site_settings_v_version_footer_links\`;`)
  await db.run(sql`DROP TABLE \`_site_settings_v\`;`)
  await db.run(sql`DROP TABLE \`_home_page_v\`;`)
  await db.run(sql`DROP TABLE \`_home_page_v_rels\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_products\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text NOT NULL,
  	\`slug\` text,
  	\`status\` text DEFAULT 'draft',
  	\`colour\` text,
  	\`tagline\` text,
  	\`price\` numeric NOT NULL,
  	\`compare_at_price\` numeric,
  	\`stock\` numeric DEFAULT 0,
  	\`description\` text,
  	\`seo_meta_title\` text,
  	\`seo_meta_description\` text,
  	\`seo_meta_image_id\` integer,
  	\`seo_og_title\` text,
  	\`seo_og_description\` text,
  	\`seo_og_image_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products\`("id", "title", "slug", "status", "colour", "tagline", "price", "compare_at_price", "stock", "description", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at") SELECT "id", "title", "slug", "status", "colour", "tagline", "price", "compare_at_price", "stock", "description", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at" FROM \`products\`;`)
  await db.run(sql`DROP TABLE \`products\`;`)
  await db.run(sql`ALTER TABLE \`__new_products\` RENAME TO \`products\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE UNIQUE INDEX \`products_slug_idx\` ON \`products\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`products_seo_seo_meta_image_idx\` ON \`products\` (\`seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_seo_seo_og_image_idx\` ON \`products\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_updated_at_idx\` ON \`products\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`products_created_at_idx\` ON \`products\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`__new_product_collections\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text NOT NULL,
  	\`slug\` text,
  	\`status\` text DEFAULT 'draft',
  	\`intro\` text,
  	\`image_id\` integer,
  	\`order\` numeric DEFAULT 100,
  	\`featured_on_home\` integer DEFAULT false,
  	\`home_order\` numeric DEFAULT 100,
  	\`home_limit\` numeric DEFAULT 4,
  	\`seo_meta_title\` text,
  	\`seo_meta_description\` text,
  	\`seo_meta_image_id\` integer,
  	\`seo_og_title\` text,
  	\`seo_og_description\` text,
  	\`seo_og_image_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_meta_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_product_collections\`("id", "title", "slug", "status", "intro", "image_id", "order", "featured_on_home", "home_order", "home_limit", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at") SELECT "id", "title", "slug", "status", "intro", "image_id", "order", "featured_on_home", "home_order", "home_limit", "seo_meta_title", "seo_meta_description", "seo_meta_image_id", "seo_og_title", "seo_og_description", "seo_og_image_id", "updated_at", "created_at" FROM \`product_collections\`;`)
  await db.run(sql`DROP TABLE \`product_collections\`;`)
  await db.run(sql`ALTER TABLE \`__new_product_collections\` RENAME TO \`product_collections\`;`)
  await db.run(sql`CREATE UNIQUE INDEX \`product_collections_slug_idx\` ON \`product_collections\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_status_idx\` ON \`product_collections\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_image_idx\` ON \`product_collections\` (\`image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_seo_seo_meta_image_idx\` ON \`product_collections\` (\`seo_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_seo_seo_og_image_idx\` ON \`product_collections\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_updated_at_idx\` ON \`product_collections\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`product_collections_created_at_idx\` ON \`product_collections\` (\`created_at\`);`)
  await db.run(sql`DROP INDEX \`site_settings__status_idx\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`_status\`;`)
  await db.run(sql`DROP INDEX \`home_page__status_idx\`;`)
  await db.run(sql`ALTER TABLE \`home_page\` DROP COLUMN \`_status\`;`)
  await db.run(sql`CREATE TABLE \`__new_products_variants\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`name\` text NOT NULL,
  	\`hex\` text NOT NULL,
  	\`stock\` numeric DEFAULT 0 NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products_variants\`("_order", "_parent_id", "id", "name", "hex", "stock") SELECT "_order", "_parent_id", "id", "name", "hex", "stock" FROM \`products_variants\`;`)
  await db.run(sql`DROP TABLE \`products_variants\`;`)
  await db.run(sql`ALTER TABLE \`__new_products_variants\` RENAME TO \`products_variants\`;`)
  await db.run(sql`CREATE INDEX \`products_variants_order_idx\` ON \`products_variants\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_variants_parent_id_idx\` ON \`products_variants\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_products_details\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`value\` text NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_products_details\`("_order", "_parent_id", "id", "label", "value") SELECT "_order", "_parent_id", "id", "label", "value" FROM \`products_details\`;`)
  await db.run(sql`DROP TABLE \`products_details\`;`)
  await db.run(sql`ALTER TABLE \`__new_products_details\` RENAME TO \`products_details\`;`)
  await db.run(sql`CREATE INDEX \`products_details_order_idx\` ON \`products_details\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_details_parent_id_idx\` ON \`products_details\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_site_settings_header_nav_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`url\` text NOT NULL,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings_header_nav_links\`("_order", "_parent_id", "id", "label", "url", "new_tab") SELECT "_order", "_parent_id", "id", "label", "url", "new_tab" FROM \`site_settings_header_nav_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings_header_nav_links\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings_header_nav_links\` RENAME TO \`site_settings_header_nav_links\`;`)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_order_idx\` ON \`site_settings_header_nav_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_parent_id_idx\` ON \`site_settings_header_nav_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`__new_site_settings_footer_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`url\` text NOT NULL,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings_footer_links\`("_order", "_parent_id", "id", "label", "url", "new_tab") SELECT "_order", "_parent_id", "id", "label", "url", "new_tab" FROM \`site_settings_footer_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings_footer_links\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings_footer_links\` RENAME TO \`site_settings_footer_links\`;`)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_order_idx\` ON \`site_settings_footer_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_parent_id_idx\` ON \`site_settings_footer_links\` (\`_parent_id\`);`)
}
