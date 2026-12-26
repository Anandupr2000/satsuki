import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_label\` text DEFAULT 'Email me when it is back';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_placeholder\` text DEFAULT 'Your email';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_button\` text DEFAULT 'Notify me';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_saving\` text DEFAULT 'Saving…';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_success\` text DEFAULT 'Thank you. We will email you once if it comes back.';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_invalid\` text DEFAULT 'Please enter a valid email address.';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_reload\` text DEFAULT 'Please reload the page and try again.';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_notify_error\` text DEFAULT 'Something went wrong. Please try again.';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_label\` text DEFAULT 'Email me when it is back';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_placeholder\` text DEFAULT 'Your email';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_button\` text DEFAULT 'Notify me';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_saving\` text DEFAULT 'Saving…';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_success\` text DEFAULT 'Thank you. We will email you once if it comes back.';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_invalid\` text DEFAULT 'Please enter a valid email address.';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_reload\` text DEFAULT 'Please reload the page and try again.';`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` ADD \`version_text_notify_error\` text DEFAULT 'Something went wrong. Please try again.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_label\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_placeholder\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_button\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_saving\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_success\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_invalid\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_reload\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_notify_error\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_label\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_placeholder\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_button\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_saving\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_success\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_invalid\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_reload\`;`)
  await db.run(sql`ALTER TABLE \`_site_settings_v\` DROP COLUMN \`version_text_notify_error\`;`)
}
