import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_prune_at\` text;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_prune_removed\` numeric;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_archive_at\` text;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_archive_key\` text;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_consolidation_check_at\` text;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_consolidation_merged\` numeric;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_consolidation_marker_saved\` integer;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` ADD \`emergency_last_emergency_error\` text;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_prune_at\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_prune_removed\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_archive_at\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_archive_key\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_consolidation_check_at\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_consolidation_merged\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_consolidation_marker_saved\`;`)
  await db.run(sql`ALTER TABLE \`observability_settings\` DROP COLUMN \`emergency_last_emergency_error\`;`)
}
