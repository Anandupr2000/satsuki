import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`error_events\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`fingerprint\` text NOT NULL,
  	\`category\` text NOT NULL,
  	\`severity\` text NOT NULL,
  	\`module\` text NOT NULL,
  	\`operation\` text,
  	\`environment\` text,
  	\`message\` text NOT NULL,
  	\`stack\` text,
  	\`entity_ref\` text,
  	\`first_seen_at\` text NOT NULL,
  	\`last_seen_at\` text NOT NULL,
  	\`occurrences\` numeric DEFAULT 1 NOT NULL,
  	\`last_event_id\` text,
  	\`last_correlation_id\` text,
  	\`recent\` text,
  	\`status\` text DEFAULT 'open' NOT NULL,
  	\`status_by\` text,
  	\`resolved_at\` text,
  	\`alerted_at\` text,
  	\`sheet_state\` text DEFAULT 'pending' NOT NULL,
  	\`sheet_attempts\` numeric DEFAULT 0,
  	\`sheet_next_attempt_at\` text,
  	\`sheet_lock_token\` text,
  	\`sheet_locked_until\` text,
  	\`sheet_last_sent_at\` text,
  	\`sheet_last_error\` text,
  	\`overview_row\` numeric,
  	\`category_row\` numeric,
  	\`status_synced\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`error_events_fingerprint_idx\` ON \`error_events\` (\`fingerprint\`);`)
  await db.run(sql`CREATE INDEX \`error_events_category_idx\` ON \`error_events\` (\`category\`);`)
  await db.run(sql`CREATE INDEX \`error_events_severity_idx\` ON \`error_events\` (\`severity\`);`)
  await db.run(sql`CREATE INDEX \`error_events_first_seen_at_idx\` ON \`error_events\` (\`first_seen_at\`);`)
  await db.run(sql`CREATE INDEX \`error_events_last_seen_at_idx\` ON \`error_events\` (\`last_seen_at\`);`)
  await db.run(sql`CREATE INDEX \`error_events_status_idx\` ON \`error_events\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`error_events_resolved_at_idx\` ON \`error_events\` (\`resolved_at\`);`)
  await db.run(sql`CREATE INDEX \`error_events_sheet_state_idx\` ON \`error_events\` (\`sheet_state\`);`)
  await db.run(sql`CREATE INDEX \`error_events_sheet_next_attempt_at_idx\` ON \`error_events\` (\`sheet_next_attempt_at\`);`)
  await db.run(sql`CREATE INDEX \`error_events_updated_at_idx\` ON \`error_events\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`error_events_created_at_idx\` ON \`error_events\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`observability_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`enabled\` integer DEFAULT false,
  	\`sheet_url\` text,
  	\`spreadsheet_id\` text,
  	\`service_account_key\` text,
  	\`key_set\` integer,
  	\`service_account_email\` text,
  	\`last_delivery_at\` text,
  	\`last_delivery_error\` text,
  	\`last_attempt_at\` text,
  	\`failures_since_ok\` numeric DEFAULT 0,
  	\`first_failure_at\` text,
  	\`last_alert_at\` text,
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`error_events_id\` integer REFERENCES error_events(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_error_events_id_idx\` ON \`payload_locked_documents_rels\` (\`error_events_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`error_events\`;`)
  await db.run(sql`DROP TABLE \`observability_settings\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	\`media_id\` integer,
  	\`products_id\` integer,
  	\`orders_id\` integer,
  	\`subscribers_id\` integer,
  	\`customers_id\` integer,
  	\`email_log_id\` integer,
  	\`email_outbox_id\` integer,
  	\`staff_notifications_id\` integer,
  	\`staff_notification_reads_id\` integer,
  	\`account_setup_tokens_id\` integer,
  	\`payment_credentials_id\` integer,
  	\`payment_audit_id\` integer,
  	\`payment_proofs_id\` integer,
  	\`staff_tokens_id\` integer,
  	\`staff_sessions_id\` integer,
  	\`auth_throttle_id\` integer,
  	\`audit_log_id\` integer,
  	\`role_config_versions_id\` integer,
  	\`role_config_drafts_id\` integer,
  	\`staff_approvals_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`orders_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`subscribers_id\`) REFERENCES \`subscribers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`customers_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`email_log_id\`) REFERENCES \`email_log\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`email_outbox_id\`) REFERENCES \`email_outbox\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_notifications_id\`) REFERENCES \`staff_notifications\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_notification_reads_id\`) REFERENCES \`staff_notification_reads\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`account_setup_tokens_id\`) REFERENCES \`account_setup_tokens\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_credentials_id\`) REFERENCES \`payment_credentials\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_audit_id\`) REFERENCES \`payment_audit\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_proofs_id\`) REFERENCES \`payment_proofs\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_tokens_id\`) REFERENCES \`staff_tokens\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_sessions_id\`) REFERENCES \`staff_sessions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`auth_throttle_id\`) REFERENCES \`auth_throttle\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`audit_log_id\`) REFERENCES \`audit_log\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`role_config_versions_id\`) REFERENCES \`role_config_versions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`role_config_drafts_id\`) REFERENCES \`role_config_drafts\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_approvals_id\`) REFERENCES \`staff_approvals\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "email_outbox_id", "staff_notifications_id", "staff_notification_reads_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id", "role_config_versions_id", "role_config_drafts_id", "staff_approvals_id") SELECT "id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "email_outbox_id", "staff_notifications_id", "staff_notification_reads_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id", "role_config_versions_id", "role_config_drafts_id", "staff_approvals_id" FROM \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`ALTER TABLE \`__new_payload_locked_documents_rels\` RENAME TO \`payload_locked_documents_rels\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_products_id_idx\` ON \`payload_locked_documents_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_orders_id_idx\` ON \`payload_locked_documents_rels\` (\`orders_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_subscribers_id_idx\` ON \`payload_locked_documents_rels\` (\`subscribers_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_customers_id_idx\` ON \`payload_locked_documents_rels\` (\`customers_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_email_log_id_idx\` ON \`payload_locked_documents_rels\` (\`email_log_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_email_outbox_id_idx\` ON \`payload_locked_documents_rels\` (\`email_outbox_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_notifications_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_notifications_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_notification_reads_i_idx\` ON \`payload_locked_documents_rels\` (\`staff_notification_reads_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_account_setup_tokens_id_idx\` ON \`payload_locked_documents_rels\` (\`account_setup_tokens_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_credentials_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_credentials_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_audit_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_audit_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_proofs_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_proofs_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_tokens_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_tokens_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_sessions_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_sessions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_auth_throttle_id_idx\` ON \`payload_locked_documents_rels\` (\`auth_throttle_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_audit_log_id_idx\` ON \`payload_locked_documents_rels\` (\`audit_log_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_role_config_versions_id_idx\` ON \`payload_locked_documents_rels\` (\`role_config_versions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_role_config_drafts_id_idx\` ON \`payload_locked_documents_rels\` (\`role_config_drafts_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_approvals_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_approvals_id\`);`)
}
