import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`restock_requests\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`email\` text NOT NULL,
  	\`product_id\` integer NOT NULL,
  	\`variant_id\` text NOT NULL,
  	\`variant_name\` text,
  	\`key\` text NOT NULL,
  	\`state\` text DEFAULT 'waiting' NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`product_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`restock_requests_product_idx\` ON \`restock_requests\` (\`product_id\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`restock_requests_key_idx\` ON \`restock_requests\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`restock_requests_state_idx\` ON \`restock_requests\` (\`state\`);`)
  await db.run(sql`CREATE INDEX \`restock_requests_updated_at_idx\` ON \`restock_requests\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`restock_requests_created_at_idx\` ON \`restock_requests\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`restock_notices\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`product_title\` text,
  	\`variant_name\` text,
  	\`subject\` text NOT NULL,
  	\`message\` text NOT NULL,
  	\`hold\` integer DEFAULT false,
  	\`state\` text DEFAULT 'draft' NOT NULL,
  	\`send_after\` text,
  	\`notified_at\` text,
  	\`sent_at\` text,
  	\`sent_by\` text,
  	\`sent_count\` numeric DEFAULT 0,
  	\`product_id\` integer NOT NULL,
  	\`variant_id\` text NOT NULL,
  	\`open_key\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`product_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`restock_notices_state_idx\` ON \`restock_notices\` (\`state\`);`)
  await db.run(sql`CREATE INDEX \`restock_notices_product_idx\` ON \`restock_notices\` (\`product_id\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`restock_notices_open_key_idx\` ON \`restock_notices\` (\`open_key\`);`)
  await db.run(sql`CREATE INDEX \`restock_notices_updated_at_idx\` ON \`restock_notices\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`restock_notices_created_at_idx\` ON \`restock_notices\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`restock_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`automatic\` integer DEFAULT false,
  	\`delay_minutes\` numeric DEFAULT 30 NOT NULL,
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`restock_requests_id\` integer REFERENCES restock_requests(id);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`restock_notices_id\` integer REFERENCES restock_notices(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_restock_requests_id_idx\` ON \`payload_locked_documents_rels\` (\`restock_requests_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_restock_notices_id_idx\` ON \`payload_locked_documents_rels\` (\`restock_notices_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`restock_requests\`;`)
  await db.run(sql`DROP TABLE \`restock_notices\`;`)
  await db.run(sql`DROP TABLE \`restock_settings\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	\`media_id\` integer,
  	\`products_id\` integer,
  	\`product_collections_id\` integer,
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
  	\`error_events_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`product_collections_id\`) REFERENCES \`product_collections\`(\`id\`) ON UPDATE no action ON DELETE cascade,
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
  	FOREIGN KEY (\`staff_approvals_id\`) REFERENCES \`staff_approvals\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`error_events_id\`) REFERENCES \`error_events\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "product_collections_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "email_outbox_id", "staff_notifications_id", "staff_notification_reads_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id", "role_config_versions_id", "role_config_drafts_id", "staff_approvals_id", "error_events_id") SELECT "id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "product_collections_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "email_outbox_id", "staff_notifications_id", "staff_notification_reads_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id", "role_config_versions_id", "role_config_drafts_id", "staff_approvals_id", "error_events_id" FROM \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`ALTER TABLE \`__new_payload_locked_documents_rels\` RENAME TO \`payload_locked_documents_rels\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_products_id_idx\` ON \`payload_locked_documents_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_product_collections_id_idx\` ON \`payload_locked_documents_rels\` (\`product_collections_id\`);`)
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
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_error_events_id_idx\` ON \`payload_locked_documents_rels\` (\`error_events_id\`);`)
}
