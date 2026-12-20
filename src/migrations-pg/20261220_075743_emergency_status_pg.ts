import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_prune_at" timestamp(3) with time zone;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_prune_removed" numeric;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_archive_at" timestamp(3) with time zone;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_archive_key" varchar;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_consolidation_check_at" timestamp(3) with time zone;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_consolidation_merged" numeric;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_consolidation_marker_saved" boolean;
  ALTER TABLE "observability_settings" ADD COLUMN "emergency_last_emergency_error" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_prune_at";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_prune_removed";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_archive_at";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_archive_key";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_consolidation_check_at";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_consolidation_merged";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_consolidation_marker_saved";
  ALTER TABLE "observability_settings" DROP COLUMN "emergency_last_emergency_error";`)
}
