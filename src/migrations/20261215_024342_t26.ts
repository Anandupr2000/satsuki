import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_cart_account_opt_in_label\` text DEFAULT 'Create an account for faster access to your orders';`)
  await db.run(sql`ALTER TABLE \`site_settings\` ADD \`text_cart_account_opt_in_description\` text DEFAULT 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.';`)
  await db.run(sql`ALTER TABLE \`email_settings\` ADD \`templates_order_received_body_setup\` text DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  You asked us to create an account for you. Choose your password here to finish setting it up:
  {setupLink}
  
  The link works once and expires after 24 hours. Until you choose a password nobody can sign in to the account.
  
  You can also follow your order any time with this private link:
  {trackingLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_title\` text DEFAULT 'Choose your password';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_intro\` text DEFAULT 'Your account is almost ready. Choose a password to finish setting it up. You will then log in with your email address and this password.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_password_label\` text DEFAULT 'New password';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_confirm_label\` text DEFAULT 'Confirm password';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_password_hint\` text DEFAULT 'At least 12 characters, with an uppercase letter, a lowercase letter, a number and a symbol.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_button\` text DEFAULT 'Save password';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_busy\` text DEFAULT 'Saving';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_mismatch\` text DEFAULT 'The two passwords do not match.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_invalid_link\` text DEFAULT 'This link has expired, was already used, or is not valid. If you already chose a password, log in instead.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_error\` text DEFAULT 'We could not finish setting up your account just now. Please try again in a moment.';`)
  await db.run(sql`ALTER TABLE \`account_settings\` ADD \`setup_login_link\` text DEFAULT 'Go to log in';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_cart_account_opt_in_label\`;`)
  await db.run(sql`ALTER TABLE \`site_settings\` DROP COLUMN \`text_cart_account_opt_in_description\`;`)
  await db.run(sql`ALTER TABLE \`email_settings\` DROP COLUMN \`templates_order_received_body_setup\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_title\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_intro\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_password_label\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_confirm_label\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_password_hint\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_button\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_busy\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_mismatch\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_invalid_link\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_error\`;`)
  await db.run(sql`ALTER TABLE \`account_settings\` DROP COLUMN \`setup_login_link\`;`)
}
