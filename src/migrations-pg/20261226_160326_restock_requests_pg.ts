import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_restock_requests_state" AS ENUM('waiting', 'queued');
  CREATE TYPE "public"."enum_restock_notices_state" AS ENUM('draft', 'sent');
  ALTER TYPE "public"."enum_staff_notifications_type" ADD VALUE 'restock';
  ALTER TYPE "public"."enum_auth_throttle_kind" ADD VALUE 'cust-restock-ip' BEFORE 'client-error-ip';
  ALTER TYPE "public"."enum_auth_throttle_kind" ADD VALUE 'cust-restock-email' BEFORE 'client-error-ip';
  CREATE TABLE "restock_requests" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"email" varchar NOT NULL,
  	"product_id" integer NOT NULL,
  	"variant_id" varchar NOT NULL,
  	"variant_name" varchar,
  	"key" varchar NOT NULL,
  	"state" "enum_restock_requests_state" DEFAULT 'waiting' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "restock_notices" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"product_title" varchar,
  	"variant_name" varchar,
  	"subject" varchar NOT NULL,
  	"message" varchar NOT NULL,
  	"hold" boolean DEFAULT false,
  	"state" "enum_restock_notices_state" DEFAULT 'draft' NOT NULL,
  	"send_after" timestamp(3) with time zone,
  	"notified_at" timestamp(3) with time zone,
  	"sent_at" timestamp(3) with time zone,
  	"sent_by" varchar,
  	"sent_count" numeric DEFAULT 0,
  	"product_id" integer NOT NULL,
  	"variant_id" varchar NOT NULL,
  	"open_key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "restock_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"automatic" boolean DEFAULT false,
  	"delay_minutes" numeric DEFAULT 30 NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "restock_requests_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "restock_notices_id" integer;
  ALTER TABLE "restock_requests" ADD CONSTRAINT "restock_requests_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "restock_notices" ADD CONSTRAINT "restock_notices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "restock_requests_product_idx" ON "restock_requests" USING btree ("product_id");
  CREATE UNIQUE INDEX "restock_requests_key_idx" ON "restock_requests" USING btree ("key");
  CREATE INDEX "restock_requests_state_idx" ON "restock_requests" USING btree ("state");
  CREATE INDEX "restock_requests_updated_at_idx" ON "restock_requests" USING btree ("updated_at");
  CREATE INDEX "restock_requests_created_at_idx" ON "restock_requests" USING btree ("created_at");
  CREATE INDEX "restock_notices_state_idx" ON "restock_notices" USING btree ("state");
  CREATE INDEX "restock_notices_product_idx" ON "restock_notices" USING btree ("product_id");
  CREATE UNIQUE INDEX "restock_notices_open_key_idx" ON "restock_notices" USING btree ("open_key");
  CREATE INDEX "restock_notices_updated_at_idx" ON "restock_notices" USING btree ("updated_at");
  CREATE INDEX "restock_notices_created_at_idx" ON "restock_notices" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_restock_requests_fk" FOREIGN KEY ("restock_requests_id") REFERENCES "public"."restock_requests"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_restock_notices_fk" FOREIGN KEY ("restock_notices_id") REFERENCES "public"."restock_notices"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_restock_requests_id_idx" ON "payload_locked_documents_rels" USING btree ("restock_requests_id");
  CREATE INDEX "payload_locked_documents_rels_restock_notices_id_idx" ON "payload_locked_documents_rels" USING btree ("restock_notices_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "restock_requests" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "restock_notices" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "restock_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "restock_requests" CASCADE;
  DROP TABLE "restock_notices" CASCADE;
  DROP TABLE "restock_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_restock_requests_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_restock_notices_fk";
  
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_staff_notifications_type";
  CREATE TYPE "public"."enum_staff_notifications_type" AS ENUM('upi_reference_submitted', 'upi_proof_uploaded', 'order_needs_review', 'email_delivery_failed', 'approval_requested', 'system_error');
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE "public"."enum_staff_notifications_type" USING "type"::"public"."enum_staff_notifications_type";
  ALTER TABLE "auth_throttle" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_auth_throttle_kind";
  CREATE TYPE "public"."enum_auth_throttle_kind" AS ENUM('account', 'ip', 'reset-email', 'reset-ip', 'cust-forgot-email', 'cust-forgot-ip', 'cust-register-ip', 'cust-setup-ip', 'client-error-ip');
  ALTER TABLE "auth_throttle" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_auth_throttle_kind" USING "kind"::"public"."enum_auth_throttle_kind";
  DROP INDEX "payload_locked_documents_rels_restock_requests_id_idx";
  DROP INDEX "payload_locked_documents_rels_restock_notices_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "restock_requests_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "restock_notices_id";
  DROP TYPE "public"."enum_restock_requests_state";
  DROP TYPE "public"."enum_restock_notices_state";`)
}
