import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`email_outbox\` ADD \`held_since\` text;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` ADD \`manual_resends\` numeric DEFAULT 0;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` ADD \`last_resend_by\` text;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` ADD \`last_resend_at\` text;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` ADD \`count\` numeric DEFAULT 1;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` ADD \`group_key\` text;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` ADD \`closed\` integer DEFAULT false;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` ADD \`last_event_at\` text;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` ADD \`seen\` text;`)
  await db.run(sql`CREATE INDEX \`staff_notifications_group_key_idx\` ON \`staff_notifications\` (\`group_key\`);`)
  await db.run(sql`CREATE INDEX \`staff_notifications_last_event_at_idx\` ON \`staff_notifications\` (\`last_event_at\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`staff_notifications_group_key_idx\`;`)
  await db.run(sql`DROP INDEX \`staff_notifications_last_event_at_idx\`;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` DROP COLUMN \`count\`;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` DROP COLUMN \`group_key\`;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` DROP COLUMN \`closed\`;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` DROP COLUMN \`last_event_at\`;`)
  await db.run(sql`ALTER TABLE \`staff_notifications\` DROP COLUMN \`seen\`;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` DROP COLUMN \`held_since\`;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` DROP COLUMN \`manual_resends\`;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` DROP COLUMN \`last_resend_by\`;`)
  await db.run(sql`ALTER TABLE \`email_outbox\` DROP COLUMN \`last_resend_at\`;`)
}
