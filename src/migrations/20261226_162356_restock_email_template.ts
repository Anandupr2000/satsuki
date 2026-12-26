import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`email_settings\` ADD \`templates_back_in_stock_subject\` text DEFAULT 'Back in stock: {item}';`)
  await db.run(sql`ALTER TABLE \`email_settings\` ADD \`templates_back_in_stock_body\` text DEFAULT 'Hi there,

Good news: {item} is back in stock.

{productLink}

Stock is limited, so it may sell out again.

You are receiving this once because you asked us to tell you when it returned.';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`email_settings\` DROP COLUMN \`templates_back_in_stock_subject\`;`)
  await db.run(sql`ALTER TABLE \`email_settings\` DROP COLUMN \`templates_back_in_stock_body\`;`)
}
