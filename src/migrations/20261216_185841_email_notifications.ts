import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`email_outbox\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`idempotency_key\` text NOT NULL,
  	\`kind\` text NOT NULL,
  	\`to\` text NOT NULL,
  	\`ref\` text,
  	\`state\` text DEFAULT 'pending' NOT NULL,
  	\`attempts\` numeric DEFAULT 0,
  	\`max_attempts\` numeric DEFAULT 6,
  	\`ambiguous_count\` numeric DEFAULT 0,
  	\`possibly_sent\` integer DEFAULT false,
  	\`next_attempt_at\` text NOT NULL,
  	\`lock_token\` text,
  	\`locked_until\` text,
  	\`last_attempt_at\` text,
  	\`accepted_at\` text,
  	\`last_failure\` text,
  	\`last_error\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`email_outbox_idempotency_key_idx\` ON \`email_outbox\` (\`idempotency_key\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_kind_idx\` ON \`email_outbox\` (\`kind\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_state_idx\` ON \`email_outbox\` (\`state\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_next_attempt_at_idx\` ON \`email_outbox\` (\`next_attempt_at\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_locked_until_idx\` ON \`email_outbox\` (\`locked_until\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_updated_at_idx\` ON \`email_outbox\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`email_outbox_created_at_idx\` ON \`email_outbox\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`staff_notifications\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`type\` text NOT NULL,
  	\`dedupe_key\` text NOT NULL,
  	\`order_id\` numeric,
  	\`order_number\` text,
  	\`meta\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`staff_notifications_type_idx\` ON \`staff_notifications\` (\`type\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`staff_notifications_dedupe_key_idx\` ON \`staff_notifications\` (\`dedupe_key\`);`)
  await db.run(sql`CREATE INDEX \`staff_notifications_updated_at_idx\` ON \`staff_notifications\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`staff_notifications_created_at_idx\` ON \`staff_notifications\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`staff_notification_reads\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text NOT NULL,
  	\`user_id\` text NOT NULL,
  	\`notification_id\` text NOT NULL,
  	\`read_at\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`staff_notification_reads_key_idx\` ON \`staff_notification_reads\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`staff_notification_reads_user_id_idx\` ON \`staff_notification_reads\` (\`user_id\`);`)
  await db.run(sql`CREATE INDEX \`staff_notification_reads_notification_id_idx\` ON \`staff_notification_reads\` (\`notification_id\`);`)
  await db.run(sql`CREATE INDEX \`staff_notification_reads_read_at_idx\` ON \`staff_notification_reads\` (\`read_at\`);`)
  await db.run(sql`CREATE INDEX \`staff_notification_reads_updated_at_idx\` ON \`staff_notification_reads\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`staff_notification_reads_created_at_idx\` ON \`staff_notification_reads\` (\`created_at\`);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`email_outbox_id\` integer REFERENCES email_outbox(id);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`staff_notifications_id\` integer REFERENCES staff_notifications(id);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`staff_notification_reads_id\` integer REFERENCES staff_notification_reads(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_email_outbox_id_idx\` ON \`payload_locked_documents_rels\` (\`email_outbox_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_notifications_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_notifications_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_notification_reads_i_idx\` ON \`payload_locked_documents_rels\` (\`staff_notification_reads_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`email_outbox\`;`)
  await db.run(sql`DROP TABLE \`staff_notifications\`;`)
  await db.run(sql`DROP TABLE \`staff_notification_reads\`;`)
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
  	\`account_setup_tokens_id\` integer,
  	\`payment_credentials_id\` integer,
  	\`payment_audit_id\` integer,
  	\`payment_proofs_id\` integer,
  	\`staff_tokens_id\` integer,
  	\`staff_sessions_id\` integer,
  	\`auth_throttle_id\` integer,
  	\`audit_log_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`orders_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`subscribers_id\`) REFERENCES \`subscribers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`customers_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`email_log_id\`) REFERENCES \`email_log\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`account_setup_tokens_id\`) REFERENCES \`account_setup_tokens\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_credentials_id\`) REFERENCES \`payment_credentials\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_audit_id\`) REFERENCES \`payment_audit\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`payment_proofs_id\`) REFERENCES \`payment_proofs\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_tokens_id\`) REFERENCES \`staff_tokens\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`staff_sessions_id\`) REFERENCES \`staff_sessions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`auth_throttle_id\`) REFERENCES \`auth_throttle\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`audit_log_id\`) REFERENCES \`audit_log\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id") SELECT "id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id", "audit_log_id" FROM \`payload_locked_documents_rels\`;`)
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
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_account_setup_tokens_id_idx\` ON \`payload_locked_documents_rels\` (\`account_setup_tokens_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_credentials_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_credentials_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_audit_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_audit_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_payment_proofs_id_idx\` ON \`payload_locked_documents_rels\` (\`payment_proofs_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_tokens_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_tokens_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_staff_sessions_id_idx\` ON \`payload_locked_documents_rels\` (\`staff_sessions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_auth_throttle_id_idx\` ON \`payload_locked_documents_rels\` (\`auth_throttle_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_audit_log_id_idx\` ON \`payload_locked_documents_rels\` (\`audit_log_id\`);`)
}
