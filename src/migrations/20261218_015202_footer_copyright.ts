import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_home_page\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`hero_image_id\` integer,
  	\`hero_eyebrow\` text DEFAULT '',
  	\`hero_heading\` text DEFAULT 'Collection One',
  	\`hero_subheading\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`hero_button_label\` text DEFAULT 'Explore',
  	\`hero_button_url\` text DEFAULT '/shop',
  	\`products_title\` text DEFAULT 'The Pieces',
  	\`products_show_count\` integer DEFAULT true,
  	\`products_count_label\` text DEFAULT 'styles',
  	\`products_limit\` numeric DEFAULT 8,
  	\`notify_show\` integer DEFAULT true,
  	\`notify_heading\` text DEFAULT 'New pieces and restocks',
  	\`notify_body\` text DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	\`notify_placeholder\` text DEFAULT 'Your email address',
  	\`notify_button_label\` text DEFAULT 'Join',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`hero_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_home_page\`("id", "hero_image_id", "hero_eyebrow", "hero_heading", "hero_subheading", "hero_button_label", "hero_button_url", "products_title", "products_show_count", "products_count_label", "products_limit", "notify_show", "notify_heading", "notify_body", "notify_placeholder", "notify_button_label", "updated_at", "created_at") SELECT "id", "hero_image_id", "hero_eyebrow", "hero_heading", "hero_subheading", "hero_button_label", "hero_button_url", "products_title", "products_show_count", "products_count_label", "products_limit", "notify_show", "notify_heading", "notify_body", "notify_placeholder", "notify_button_label", "updated_at", "created_at" FROM \`home_page\`;`)
  await db.run(sql`DROP TABLE \`home_page\`;`)
  await db.run(sql`ALTER TABLE \`__new_home_page\` RENAME TO \`home_page\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`home_page_hero_hero_image_idx\` ON \`home_page\` (\`hero_image_id\`);`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`footer_copyright\` text DEFAULT '© {year} Satsuki. All rights reserved.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_home_page\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`hero_image_id\` integer,
  	\`hero_eyebrow\` text DEFAULT '',
  	\`hero_heading\` text DEFAULT 'Collection One',
  	\`hero_subheading\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`hero_button_label\` text DEFAULT 'Shop the collection',
  	\`hero_button_url\` text DEFAULT '/shop',
  	\`products_title\` text DEFAULT 'The Pieces',
  	\`products_show_count\` integer DEFAULT true,
  	\`products_count_label\` text DEFAULT 'styles',
  	\`products_limit\` numeric DEFAULT 8,
  	\`notify_show\` integer DEFAULT true,
  	\`notify_heading\` text DEFAULT 'New pieces and restocks',
  	\`notify_body\` text DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	\`notify_placeholder\` text DEFAULT 'Your email address',
  	\`notify_button_label\` text DEFAULT 'Join',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`hero_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_home_page\`("id", "hero_image_id", "hero_eyebrow", "hero_heading", "hero_subheading", "hero_button_label", "hero_button_url", "products_title", "products_show_count", "products_count_label", "products_limit", "notify_show", "notify_heading", "notify_body", "notify_placeholder", "notify_button_label", "updated_at", "created_at") SELECT "id", "hero_image_id", "hero_eyebrow", "hero_heading", "hero_subheading", "hero_button_label", "hero_button_url", "products_title", "products_show_count", "products_count_label", "products_limit", "notify_show", "notify_heading", "notify_body", "notify_placeholder", "notify_button_label", "updated_at", "created_at" FROM \`home_page\`;`)
  await db.run(sql`DROP TABLE \`home_page\`;`)
  await db.run(sql`ALTER TABLE \`__new_home_page\` RENAME TO \`home_page\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`home_page_hero_hero_image_idx\` ON \`home_page\` (\`hero_image_id\`);`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`footer_copyright\`;`)
}
