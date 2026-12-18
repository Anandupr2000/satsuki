import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`storage_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`provider\` text DEFAULT 'auto',
  	\`endpoint\` text,
  	\`region\` text DEFAULT 'auto',
  	\`bucket_media\` text,
  	\`bucket_proofs\` text,
  	\`access_key_id\` text,
  	\`secret_access_key\` text,
  	\`access_key_id_set\` integer DEFAULT false,
  	\`secret_access_key_set\` integer DEFAULT false,
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`ALTER TABLE \`media\` ADD \`prefix\` text DEFAULT 'media';`)
  await db.run(sql`ALTER TABLE \`media\` ADD \`_objectkey\` text;`)
  await db.run(sql`ALTER TABLE \`payment_proofs\` ADD \`prefix\` text DEFAULT 'payment-proofs';`)
  await db.run(sql`ALTER TABLE \`payment_proofs\` ADD \`_objectkey\` text;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`storage_settings\`;`)
  await db.run(sql`ALTER TABLE \`media\` DROP COLUMN \`prefix\`;`)
  await db.run(sql`ALTER TABLE \`media\` DROP COLUMN \`_objectkey\`;`)
  await db.run(sql`ALTER TABLE \`payment_proofs\` DROP COLUMN \`prefix\`;`)
  await db.run(sql`ALTER TABLE \`payment_proofs\` DROP COLUMN \`_objectkey\`;`)
}
