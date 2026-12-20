import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_meta_title\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_meta_description\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_meta_image_id\` integer REFERENCES media(id);`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_og_title\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_og_description\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_shop_og_image_id\` integer REFERENCES media(id);`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_meta_title\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_meta_description\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_meta_image_id\` integer REFERENCES media(id);`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_og_title\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_og_description\` text;`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`seo_collections_og_image_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_shop_seo_shop_meta_image_idx\` ON \`site_settings\` (\`seo_shop_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_shop_seo_shop_og_image_idx\` ON \`site_settings\` (\`seo_shop_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_collections_seo_collections_meta_image_idx\` ON \`site_settings\` (\`seo_collections_meta_image_id\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_collections_seo_collections_og_image_idx\` ON \`site_settings\` (\`seo_collections_og_image_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_site_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`brand_name\` text DEFAULT 'SATSUKI',
  	\`logo_id\` integer,
  	\`seo_title\` text DEFAULT 'SATSUKI — Embroidered unstitched salwar suit sets',
  	\`seo_description\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`seo_og_image_id\` integer,
  	\`header_bag_label\` text DEFAULT 'Bag',
  	\`header_show_button\` integer DEFAULT true,
  	\`header_button_label\` text DEFAULT 'Instagram',
  	\`header_button_url\` text DEFAULT 'https://www.instagram.com/satsuki.co',
  	\`header_button_new_tab\` integer DEFAULT true,
  	\`footer_tagline\` text DEFAULT 'Selected in Kerala',
  	\`footer_copyright\` text DEFAULT '© {year} Satsuki. All rights reserved.',
  	\`custom_css\` text,
  	\`theme_paper\` text DEFAULT '#f8f0e7',
  	\`theme_band\` text DEFAULT '#efe6db',
  	\`theme_ink\` text DEFAULT '#3f2a1c',
  	\`theme_muted\` text DEFAULT '#7b5e4d',
  	\`theme_brand\` text DEFAULT '#774b30',
  	\`text_shop_title\` text DEFAULT 'Collection One',
  	\`text_shop_empty\` text DEFAULT 'No pieces are available right now. Check back soon.',
  	\`text_add_to_bag\` text DEFAULT 'Add to bag',
  	\`text_added_to_bag\` text DEFAULT 'Added to bag',
  	\`text_sold_out\` text DEFAULT 'Sold out',
  	\`text_in_stock\` text DEFAULT 'In stock',
  	\`text_low_stock\` text DEFAULT 'Only {n} left',
  	\`text_product_note\` text DEFAULT 'Unstitched, ready to be tailored',
  	\`text_bag_link\` text DEFAULT 'View bag and checkout',
  	\`text_colour_label\` text DEFAULT 'Colour',
  	\`text_enlarge_image\` text DEFAULT 'Enlarge image',
  	\`text_close_image\` text DEFAULT 'Close',
  	\`text_previous_image\` text DEFAULT 'Previous photo',
  	\`text_next_image\` text DEFAULT 'Next photo',
  	\`text_cart_title\` text DEFAULT 'Your bag',
  	\`text_cart_empty\` text DEFAULT 'Your bag is empty.',
  	\`text_cart_empty_button\` text DEFAULT 'Browse the collection',
  	\`text_subtotal_label\` text DEFAULT 'Subtotal',
  	\`text_shipping_note\` text DEFAULT 'Review your order total before paying at checkout.',
  	\`text_checkout_button\` text DEFAULT 'Checkout',
  	\`text_checkout_busy\` text DEFAULT 'Redirecting to payment',
  	\`text_remove_label\` text DEFAULT 'Remove',
  	\`text_cart_account_opt_in_label\` text DEFAULT 'Create an account for faster access to your orders',
  	\`text_cart_account_opt_in_description\` text DEFAULT 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.',
  	\`text_subscribe_joining\` text DEFAULT 'Joining',
  	\`text_subscribe_success\` text DEFAULT 'Thank you. We''ll email you about new pieces and restocks.',
  	\`text_subscribe_invalid\` text DEFAULT 'Enter a valid email address and try again.',
  	\`text_subscribe_error\` text DEFAULT 'Something went wrong. Please try again.',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_site_settings\`("id", "brand_name", "logo_id", "seo_title", "seo_description", "seo_og_image_id", "header_bag_label", "header_show_button", "header_button_label", "header_button_url", "header_button_new_tab", "footer_tagline", "footer_copyright", "custom_css", "theme_paper", "theme_band", "theme_ink", "theme_muted", "theme_brand", "text_shop_title", "text_shop_empty", "text_add_to_bag", "text_added_to_bag", "text_sold_out", "text_in_stock", "text_low_stock", "text_product_note", "text_bag_link", "text_colour_label", "text_enlarge_image", "text_close_image", "text_previous_image", "text_next_image", "text_cart_title", "text_cart_empty", "text_cart_empty_button", "text_subtotal_label", "text_shipping_note", "text_checkout_button", "text_checkout_busy", "text_remove_label", "text_cart_account_opt_in_label", "text_cart_account_opt_in_description", "text_subscribe_joining", "text_subscribe_success", "text_subscribe_invalid", "text_subscribe_error", "updated_at", "created_at") SELECT "id", "brand_name", "logo_id", "seo_title", "seo_description", "seo_og_image_id", "header_bag_label", "header_show_button", "header_button_label", "header_button_url", "header_button_new_tab", "footer_tagline", "footer_copyright", "custom_css", "theme_paper", "theme_band", "theme_ink", "theme_muted", "theme_brand", "text_shop_title", "text_shop_empty", "text_add_to_bag", "text_added_to_bag", "text_sold_out", "text_in_stock", "text_low_stock", "text_product_note", "text_bag_link", "text_colour_label", "text_enlarge_image", "text_close_image", "text_previous_image", "text_next_image", "text_cart_title", "text_cart_empty", "text_cart_empty_button", "text_subtotal_label", "text_shipping_note", "text_checkout_button", "text_checkout_busy", "text_remove_label", "text_cart_account_opt_in_label", "text_cart_account_opt_in_description", "text_subscribe_joining", "text_subscribe_success", "text_subscribe_invalid", "text_subscribe_error", "updated_at", "created_at" FROM \`site_settings\`;`)
  await db.run(sql`DROP TABLE \`site_settings\`;`)
  await db.run(sql`ALTER TABLE \`__new_site_settings\` RENAME TO \`site_settings\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`site_settings_logo_idx\` ON \`site_settings\` (\`logo_id\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_seo_seo_og_image_idx\` ON \`site_settings\` (\`seo_og_image_id\`);`)
}
