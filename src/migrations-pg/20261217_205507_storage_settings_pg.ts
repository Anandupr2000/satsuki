import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_storage_settings_provider" AS ENUM('auto', 'local', 's3');
  CREATE TABLE "storage_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum_storage_settings_provider" DEFAULT 'auto',
  	"endpoint" varchar,
  	"region" varchar DEFAULT 'auto',
  	"bucket_media" varchar,
  	"bucket_proofs" varchar,
  	"access_key_id" varchar,
  	"secret_access_key" varchar,
  	"access_key_id_set" boolean DEFAULT false,
  	"secret_access_key_set" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "media" ADD COLUMN "prefix" varchar DEFAULT 'media';
  ALTER TABLE "media" ADD COLUMN "_objectkey" varchar;
  ALTER TABLE "payment_proofs" ADD COLUMN "prefix" varchar DEFAULT 'payment-proofs';
  ALTER TABLE "payment_proofs" ADD COLUMN "_objectkey" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "storage_settings" CASCADE;
  ALTER TABLE "media" DROP COLUMN "prefix";
  ALTER TABLE "media" DROP COLUMN "_objectkey";
  ALTER TABLE "payment_proofs" DROP COLUMN "prefix";
  ALTER TABLE "payment_proofs" DROP COLUMN "_objectkey";
  DROP TYPE "public"."enum_storage_settings_provider";`)
}
