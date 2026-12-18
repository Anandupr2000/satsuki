import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`orders\` ADD \`receipt_claimed_at\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`receipt_attempts\` numeric DEFAULT 0;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`receipt_last_failure\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`receipt_next_attempt_at\` text;`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`confirm_setup_done\` text DEFAULT 'Your password is saved. Log in with your email address and this password to see your order.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`confirm_setup_email_sent\` text DEFAULT 'We sent a link to {email} so you can choose your password. It works for 24 hours.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`confirm_setup_fallback\` text DEFAULT 'Did not get the email? Check your spam folder, or contact us with your order number and we will help.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`receipt_claimed_at\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`receipt_attempts\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`receipt_last_failure\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`receipt_next_attempt_at\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`confirm_setup_done\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`confirm_setup_email_sent\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`confirm_setup_fallback\`;`)
}
