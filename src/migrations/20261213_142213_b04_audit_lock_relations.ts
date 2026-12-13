import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`audit_log\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`event_id\` text NOT NULL,
  	\`at\` text NOT NULL,
  	\`correlation_id\` text NOT NULL,
  	\`category\` text NOT NULL,
  	\`action\` text NOT NULL,
  	\`outcome\` text NOT NULL,
  	\`severity\` text NOT NULL,
  	\`retention_class\` text NOT NULL,
  	\`actor_id\` text,
  	\`actor_kind\` text NOT NULL,
  	\`actor_role\` text,
  	\`actor_name\` text,
  	\`permission_version\` numeric,
  	\`resource_type\` text,
  	\`resource_id\` text,
  	\`reason\` text,
  	\`before\` text,
  	\`after\` text,
  	\`ip\` text,
  	\`user_agent\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`audit_log_event_id_idx\` ON \`audit_log\` (\`event_id\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_at_idx\` ON \`audit_log\` (\`at\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_correlation_id_idx\` ON \`audit_log\` (\`correlation_id\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_category_idx\` ON \`audit_log\` (\`category\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_action_idx\` ON \`audit_log\` (\`action\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_outcome_idx\` ON \`audit_log\` (\`outcome\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_severity_idx\` ON \`audit_log\` (\`severity\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_actor_id_idx\` ON \`audit_log\` (\`actor_id\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_resource_type_idx\` ON \`audit_log\` (\`resource_type\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_resource_id_idx\` ON \`audit_log\` (\`resource_id\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_updated_at_idx\` ON \`audit_log\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`audit_log_created_at_idx\` ON \`audit_log\` (\`created_at\`);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`audit_log_id\` integer REFERENCES audit_log(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_audit_log_id_idx\` ON \`payload_locked_documents_rels\` (\`audit_log_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`audit_log\`;`)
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
  	FOREIGN KEY (\`auth_throttle_id\`) REFERENCES \`auth_throttle\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id") SELECT "id", "order", "parent_id", "path", "users_id", "media_id", "products_id", "orders_id", "subscribers_id", "customers_id", "email_log_id", "account_setup_tokens_id", "payment_credentials_id", "payment_audit_id", "payment_proofs_id", "staff_tokens_id", "staff_sessions_id", "auth_throttle_id" FROM \`payload_locked_documents_rels\`;`)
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
}
