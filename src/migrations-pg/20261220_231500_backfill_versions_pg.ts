import { MigrateUpArgs, MigrateDownArgs } from '@payloadcms/db-postgres'
import { backfillVersions } from '../lib/backfillVersions'

// Data only: gives existing products and collections their first version so the admin lists show them.
export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  console.log('backfill versions:', await backfillVersions(payload, req))
}

export async function down({}: MigrateDownArgs): Promise<void> {
  // nothing to undo: the extra version rows are harmless
}
