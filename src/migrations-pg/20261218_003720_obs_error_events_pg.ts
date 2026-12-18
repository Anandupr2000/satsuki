import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_error_events_category" AS ENUM('checkout', 'payment', 'upi', 'auth', 'order', 'email', 'inventory', 'cms_admin', 'api_server', 'frontend', 'system');
  CREATE TYPE "public"."enum_error_events_severity" AS ENUM('critical', 'error', 'warning', 'info');
  CREATE TYPE "public"."enum_error_events_status" AS ENUM('open', 'acknowledged', 'resolved');
  CREATE TYPE "public"."enum_error_events_sheet_state" AS ENUM('pending', 'processing', 'sent', 'dead', 'skipped');
  ALTER TYPE "public"."enum_staff_notifications_type" ADD VALUE 'system_error';
  ALTER TYPE "public"."enum_auth_throttle_kind" ADD VALUE 'client-error-ip';
  CREATE TABLE "error_events" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"fingerprint" varchar NOT NULL,
  	"category" "enum_error_events_category" NOT NULL,
  	"severity" "enum_error_events_severity" NOT NULL,
  	"module" varchar NOT NULL,
  	"operation" varchar,
  	"environment" varchar,
  	"message" varchar NOT NULL,
  	"stack" varchar,
  	"entity_ref" varchar,
  	"first_seen_at" timestamp(3) with time zone NOT NULL,
  	"last_seen_at" timestamp(3) with time zone NOT NULL,
  	"occurrences" numeric DEFAULT 1 NOT NULL,
  	"last_event_id" varchar,
  	"last_correlation_id" varchar,
  	"recent" jsonb,
  	"status" "enum_error_events_status" DEFAULT 'open' NOT NULL,
  	"status_by" varchar,
  	"resolved_at" timestamp(3) with time zone,
  	"alerted_at" timestamp(3) with time zone,
  	"sheet_state" "enum_error_events_sheet_state" DEFAULT 'pending' NOT NULL,
  	"sheet_attempts" numeric DEFAULT 0,
  	"sheet_next_attempt_at" timestamp(3) with time zone,
  	"sheet_lock_token" varchar,
  	"sheet_locked_until" timestamp(3) with time zone,
  	"sheet_last_sent_at" timestamp(3) with time zone,
  	"sheet_last_error" varchar,
  	"overview_row" numeric,
  	"category_row" numeric,
  	"status_synced" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "observability_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"enabled" boolean DEFAULT false,
  	"sheet_url" varchar,
  	"spreadsheet_id" varchar,
  	"service_account_key" varchar,
  	"key_set" boolean,
  	"service_account_email" varchar,
  	"last_delivery_at" timestamp(3) with time zone,
  	"last_delivery_error" varchar,
  	"last_attempt_at" timestamp(3) with time zone,
  	"failures_since_ok" numeric DEFAULT 0,
  	"first_failure_at" timestamp(3) with time zone,
  	"last_alert_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "error_events_id" integer;
  CREATE UNIQUE INDEX "error_events_fingerprint_idx" ON "error_events" USING btree ("fingerprint");
  CREATE INDEX "error_events_category_idx" ON "error_events" USING btree ("category");
  CREATE INDEX "error_events_severity_idx" ON "error_events" USING btree ("severity");
  CREATE INDEX "error_events_first_seen_at_idx" ON "error_events" USING btree ("first_seen_at");
  CREATE INDEX "error_events_last_seen_at_idx" ON "error_events" USING btree ("last_seen_at");
  CREATE INDEX "error_events_status_idx" ON "error_events" USING btree ("status");
  CREATE INDEX "error_events_resolved_at_idx" ON "error_events" USING btree ("resolved_at");
  CREATE INDEX "error_events_sheet_state_idx" ON "error_events" USING btree ("sheet_state");
  CREATE INDEX "error_events_sheet_next_attempt_at_idx" ON "error_events" USING btree ("sheet_next_attempt_at");
  CREATE INDEX "error_events_updated_at_idx" ON "error_events" USING btree ("updated_at");
  CREATE INDEX "error_events_created_at_idx" ON "error_events" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_error_events_fk" FOREIGN KEY ("error_events_id") REFERENCES "public"."error_events"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_error_events_id_idx" ON "payload_locked_documents_rels" USING btree ("error_events_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "error_events" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "observability_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "error_events" CASCADE;
  DROP TABLE "observability_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_error_events_fk";
  
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_staff_notifications_type";
  CREATE TYPE "public"."enum_staff_notifications_type" AS ENUM('upi_reference_submitted', 'upi_proof_uploaded', 'order_needs_review', 'email_delivery_failed', 'approval_requested');
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE "public"."enum_staff_notifications_type" USING "type"::"public"."enum_staff_notifications_type";
  ALTER TABLE "auth_throttle" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_auth_throttle_kind";
  CREATE TYPE "public"."enum_auth_throttle_kind" AS ENUM('account', 'ip', 'reset-email', 'reset-ip', 'cust-forgot-email', 'cust-forgot-ip', 'cust-register-ip', 'cust-setup-ip');
  ALTER TABLE "auth_throttle" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_auth_throttle_kind" USING "kind"::"public"."enum_auth_throttle_kind";
  DROP INDEX "payload_locked_documents_rels_error_events_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "error_events_id";
  DROP TYPE "public"."enum_error_events_category";
  DROP TYPE "public"."enum_error_events_severity";
  DROP TYPE "public"."enum_error_events_status";
  DROP TYPE "public"."enum_error_events_sheet_state";`)
}
