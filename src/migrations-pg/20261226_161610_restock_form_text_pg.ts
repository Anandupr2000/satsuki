import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" ADD COLUMN "text_notify_label" varchar DEFAULT 'Email me when it is back';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_placeholder" varchar DEFAULT 'Your email';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_button" varchar DEFAULT 'Notify me';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_saving" varchar DEFAULT 'Saving…';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_success" varchar DEFAULT 'Thank you. We will email you once if it comes back.';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_invalid" varchar DEFAULT 'Please enter a valid email address.';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_reload" varchar DEFAULT 'Please reload the page and try again.';
  ALTER TABLE "site_settings" ADD COLUMN "text_notify_error" varchar DEFAULT 'Something went wrong. Please try again.';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_label" varchar DEFAULT 'Email me when it is back';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_placeholder" varchar DEFAULT 'Your email';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_button" varchar DEFAULT 'Notify me';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_saving" varchar DEFAULT 'Saving…';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_success" varchar DEFAULT 'Thank you. We will email you once if it comes back.';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_invalid" varchar DEFAULT 'Please enter a valid email address.';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_reload" varchar DEFAULT 'Please reload the page and try again.';
  ALTER TABLE "_site_settings_v" ADD COLUMN "version_text_notify_error" varchar DEFAULT 'Something went wrong. Please try again.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "site_settings" DROP COLUMN "text_notify_label";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_placeholder";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_button";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_saving";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_success";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_invalid";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_reload";
  ALTER TABLE "site_settings" DROP COLUMN "text_notify_error";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_label";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_placeholder";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_button";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_saving";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_success";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_invalid";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_reload";
  ALTER TABLE "_site_settings_v" DROP COLUMN "version_text_notify_error";`)
}
