import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_staff_approvals_workflow" AS ENUM('staff_email_change');
  CREATE TYPE "public"."enum_staff_approvals_status" AS ENUM('pending', 'approved', 'rejected', 'cancelled', 'expired', 'completed', 'failed');
  ALTER TYPE "public"."enum_staff_notifications_type" ADD VALUE 'approval_requested';
  ALTER TYPE "public"."enum_staff_tokens_purpose" ADD VALUE 'staff_email_verify';
  CREATE TABLE "staff_approvals" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"workflow" "enum_staff_approvals_workflow" NOT NULL,
  	"status" "enum_staff_approvals_status" DEFAULT 'pending' NOT NULL,
  	"subject_id" integer NOT NULL,
  	"requester_id" integer NOT NULL,
  	"reviewer_id" integer,
  	"old_email" varchar,
  	"new_email" varchar,
  	"reason" varchar,
  	"review_note" varchar,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"reviewed_at" timestamp(3) with time zone,
  	"verify_expires_at" timestamp(3) with time zone,
  	"completed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "staff_approvals_id" integer;
  ALTER TABLE "staff_approvals" ADD CONSTRAINT "staff_approvals_subject_id_users_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "staff_approvals" ADD CONSTRAINT "staff_approvals_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "staff_approvals" ADD CONSTRAINT "staff_approvals_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "staff_approvals_workflow_idx" ON "staff_approvals" USING btree ("workflow");
  CREATE INDEX "staff_approvals_status_idx" ON "staff_approvals" USING btree ("status");
  CREATE INDEX "staff_approvals_subject_idx" ON "staff_approvals" USING btree ("subject_id");
  CREATE INDEX "staff_approvals_requester_idx" ON "staff_approvals" USING btree ("requester_id");
  CREATE INDEX "staff_approvals_reviewer_idx" ON "staff_approvals" USING btree ("reviewer_id");
  CREATE INDEX "staff_approvals_updated_at_idx" ON "staff_approvals" USING btree ("updated_at");
  CREATE INDEX "staff_approvals_created_at_idx" ON "staff_approvals" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_approvals_fk" FOREIGN KEY ("staff_approvals_id") REFERENCES "public"."staff_approvals"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_staff_approvals_id_idx" ON "payload_locked_documents_rels" USING btree ("staff_approvals_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "staff_approvals" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "staff_approvals" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_staff_approvals_fk";
  
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE text;
  DROP TYPE "public"."enum_staff_notifications_type";
  CREATE TYPE "public"."enum_staff_notifications_type" AS ENUM('upi_reference_submitted', 'upi_proof_uploaded', 'order_needs_review', 'email_delivery_failed');
  ALTER TABLE "staff_notifications" ALTER COLUMN "type" SET DATA TYPE "public"."enum_staff_notifications_type" USING "type"::"public"."enum_staff_notifications_type";
  ALTER TABLE "staff_tokens" ALTER COLUMN "purpose" SET DATA TYPE text;
  DROP TYPE "public"."enum_staff_tokens_purpose";
  CREATE TYPE "public"."enum_staff_tokens_purpose" AS ENUM('staff_invite', 'staff_reset');
  ALTER TABLE "staff_tokens" ALTER COLUMN "purpose" SET DATA TYPE "public"."enum_staff_tokens_purpose" USING "purpose"::"public"."enum_staff_tokens_purpose";
  DROP INDEX "payload_locked_documents_rels_staff_approvals_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "staff_approvals_id";
  DROP TYPE "public"."enum_staff_approvals_workflow";
  DROP TYPE "public"."enum_staff_approvals_status";`)
}
