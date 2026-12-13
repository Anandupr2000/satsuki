import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`users_role_history\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`role\` text,
  	\`at\` text,
  	\`by\` text,
  	\`reason\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`users_role_history_order_idx\` ON \`users_role_history\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`users_role_history_parent_id_idx\` ON \`users_role_history\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`users_sessions\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`created_at\` text,
  	\`expires_at\` text NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`users_sessions_order_idx\` ON \`users_sessions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`users_sessions_parent_id_idx\` ON \`users_sessions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`users\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`phone\` text,
  	\`photo_id\` integer,
  	\`role\` text,
  	\`designation\` text,
  	\`status\` text DEFAULT 'active',
  	\`onboarding_state\` text DEFAULT 'complete',
  	\`must_change_password\` integer DEFAULT false,
  	\`temp_password_expires_at\` text,
  	\`temp_password_fingerprint\` text,
  	\`is_emergency\` integer DEFAULT false,
  	\`permission_version\` numeric DEFAULT 0,
  	\`created_by_id\` integer,
  	\`last_login_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`email\` text NOT NULL,
  	\`reset_password_token\` text,
  	\`reset_password_expiration\` text,
  	\`salt\` text,
  	\`hash\` text,
  	\`reset_password_requested_at\` text,
  	FOREIGN KEY (\`photo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`created_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`users_photo_idx\` ON \`users\` (\`photo_id\`);`)
  await db.run(sql`CREATE INDEX \`users_created_by_idx\` ON \`users\` (\`created_by_id\`);`)
  await db.run(sql`CREATE INDEX \`users_updated_at_idx\` ON \`users\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`users_created_at_idx\` ON \`users\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_email_idx\` ON \`users\` (\`email\`);`)
  await db.run(sql`CREATE TABLE \`media\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`alt\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`url\` text,
  	\`thumbnail_u_r_l\` text,
  	\`filename\` text,
  	\`mime_type\` text,
  	\`filesize\` numeric,
  	\`width\` numeric,
  	\`height\` numeric,
  	\`focal_x\` numeric,
  	\`focal_y\` numeric,
  	\`sizes_thumb_url\` text,
  	\`sizes_thumb_width\` numeric,
  	\`sizes_thumb_height\` numeric,
  	\`sizes_thumb_mime_type\` text,
  	\`sizes_thumb_filesize\` numeric,
  	\`sizes_thumb_filename\` text,
  	\`sizes_card_url\` text,
  	\`sizes_card_width\` numeric,
  	\`sizes_card_height\` numeric,
  	\`sizes_card_mime_type\` text,
  	\`sizes_card_filesize\` numeric,
  	\`sizes_card_filename\` text
  );
  `)
  await db.run(sql`CREATE INDEX \`media_updated_at_idx\` ON \`media\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`media_created_at_idx\` ON \`media\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`media_filename_idx\` ON \`media\` (\`filename\`);`)
  await db.run(sql`CREATE INDEX \`media_sizes_thumb_sizes_thumb_filename_idx\` ON \`media\` (\`sizes_thumb_filename\`);`)
  await db.run(sql`CREATE INDEX \`media_sizes_card_sizes_card_filename_idx\` ON \`media\` (\`sizes_card_filename\`);`)
  await db.run(sql`CREATE TABLE \`products_variants\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`name\` text NOT NULL,
  	\`hex\` text NOT NULL,
  	\`stock\` numeric DEFAULT 0 NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_variants_order_idx\` ON \`products_variants\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_variants_parent_id_idx\` ON \`products_variants\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_details\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`value\` text NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_details_order_idx\` ON \`products_details\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_details_parent_id_idx\` ON \`products_details\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text NOT NULL,
  	\`slug\` text,
  	\`status\` text DEFAULT 'draft',
  	\`colour\` text,
  	\`tagline\` text,
  	\`price\` numeric NOT NULL,
  	\`compare_at_price\` numeric,
  	\`stock\` numeric DEFAULT 0,
  	\`description\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_slug_idx\` ON \`products\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`products_updated_at_idx\` ON \`products\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`products_created_at_idx\` ON \`products\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`products_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`media_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_rels_order_idx\` ON \`products_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`products_rels_parent_idx\` ON \`products_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_rels_path_idx\` ON \`products_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`products_rels_media_id_idx\` ON \`products_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE TABLE \`orders_items\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`product_id\` integer,
  	\`title\` text NOT NULL,
  	\`variant\` text,
  	\`variant_id\` text,
  	\`price\` numeric NOT NULL,
  	\`quantity\` numeric NOT NULL,
  	FOREIGN KEY (\`product_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`orders_items_order_idx\` ON \`orders_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`orders_items_parent_id_idx\` ON \`orders_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`orders_items_product_idx\` ON \`orders_items\` (\`product_id\`);`)
  await db.run(sql`CREATE TABLE \`orders_status_history\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`status\` text,
  	\`at\` text,
  	\`by\` text,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`orders_status_history_order_idx\` ON \`orders_status_history\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`orders_status_history_parent_id_idx\` ON \`orders_status_history\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`orders\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order_number\` text NOT NULL,
  	\`status\` text DEFAULT 'awaiting_payment',
  	\`needs_review\` integer DEFAULT false,
  	\`review_note\` text,
  	\`customer_name\` text,
  	\`customer_email\` text,
  	\`customer_phone\` text,
  	\`total\` numeric NOT NULL,
  	\`shipping_address_line1\` text,
  	\`shipping_address_line2\` text,
  	\`shipping_address_city\` text,
  	\`shipping_address_state\` text,
  	\`shipping_address_postal_code\` text,
  	\`shipping_address_country\` text,
  	\`tracking_number\` text,
  	\`payment_method\` text DEFAULT 'stripe',
  	\`payment_provider\` text,
  	\`payment_mode\` text,
  	\`payment_revision\` numeric,
  	\`upi_reference\` text,
  	\`upi_proof_id\` integer,
  	\`upi_reference_at\` text,
  	\`upi_attempts\` numeric DEFAULT 0,
  	\`amount_paid\` numeric,
  	\`paid_at\` text,
  	\`stripe_session_id\` text,
  	\`stripe_payment_intent_id\` text,
  	\`confirmed_via\` text,
  	\`confirmed_by_id\` integer,
  	\`confirmed_at\` text,
  	\`payment_response\` text,
  	\`stock_reserved\` integer DEFAULT false,
  	\`stock_released_at\` text,
  	\`expires_at\` text,
  	\`started_by_customer_id\` integer,
  	\`customer_id\` integer,
  	\`customer_type\` text DEFAULT 'guest',
  	\`account_opt_in\` integer DEFAULT false,
  	\`account_opt_in_at\` text,
  	\`account_opt_in_handled_at\` text,
  	\`courier_name\` text,
  	\`tracking_url\` text,
  	\`dispatched_at\` text,
  	\`link_version\` numeric DEFAULT 1,
  	\`order_received_email_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`upi_proof_id\`) REFERENCES \`payment_proofs\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`confirmed_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`started_by_customer_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`customer_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`orders_order_number_idx\` ON \`orders\` (\`order_number\`);`)
  await db.run(sql`CREATE INDEX \`orders_upi_reference_idx\` ON \`orders\` (\`upi_reference\`);`)
  await db.run(sql`CREATE INDEX \`orders_upi_proof_idx\` ON \`orders\` (\`upi_proof_id\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`orders_stripe_session_id_idx\` ON \`orders\` (\`stripe_session_id\`);`)
  await db.run(sql`CREATE INDEX \`orders_confirmed_by_idx\` ON \`orders\` (\`confirmed_by_id\`);`)
  await db.run(sql`CREATE INDEX \`orders_started_by_customer_idx\` ON \`orders\` (\`started_by_customer_id\`);`)
  await db.run(sql`CREATE INDEX \`orders_customer_idx\` ON \`orders\` (\`customer_id\`);`)
  await db.run(sql`CREATE INDEX \`orders_updated_at_idx\` ON \`orders\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`orders_created_at_idx\` ON \`orders\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`subscribers\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`email\` text NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`subscribers_email_idx\` ON \`subscribers\` (\`email\`);`)
  await db.run(sql`CREATE INDEX \`subscribers_updated_at_idx\` ON \`subscribers\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`subscribers_created_at_idx\` ON \`subscribers\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`customers_sessions\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`created_at\` text,
  	\`expires_at\` text NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`customers_sessions_order_idx\` ON \`customers_sessions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`customers_sessions_parent_id_idx\` ON \`customers_sessions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`customers\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`phone\` text,
  	\`email_verified\` integer DEFAULT false,
  	\`password_set\` integer DEFAULT true,
  	\`account_origin\` text DEFAULT 'self_registered',
  	\`setup_completed_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`email\` text NOT NULL,
  	\`reset_password_token\` text,
  	\`reset_password_expiration\` text,
  	\`salt\` text,
  	\`hash\` text,
  	\`reset_password_requested_at\` text,
  	\`login_attempts\` numeric DEFAULT 0,
  	\`lock_until\` text
  );
  `)
  await db.run(sql`CREATE INDEX \`customers_updated_at_idx\` ON \`customers\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`customers_created_at_idx\` ON \`customers\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`customers_email_idx\` ON \`customers\` (\`email\`);`)
  await db.run(sql`CREATE TABLE \`email_log\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`to\` text,
  	\`kind\` text,
  	\`provider\` text,
  	\`status\` text,
  	\`error\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`email_log_updated_at_idx\` ON \`email_log\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`email_log_created_at_idx\` ON \`email_log\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`account_setup_tokens\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`token_hash\` text NOT NULL,
  	\`purpose\` text NOT NULL,
  	\`customer_id\` integer NOT NULL,
  	\`order_id\` integer NOT NULL,
  	\`expires_at\` text NOT NULL,
  	\`consumed_at\` text,
  	\`revoked_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`customer_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`order_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`account_setup_tokens_token_hash_idx\` ON \`account_setup_tokens\` (\`token_hash\`);`)
  await db.run(sql`CREATE INDEX \`account_setup_tokens_customer_idx\` ON \`account_setup_tokens\` (\`customer_id\`);`)
  await db.run(sql`CREATE INDEX \`account_setup_tokens_order_idx\` ON \`account_setup_tokens\` (\`order_id\`);`)
  await db.run(sql`CREATE INDEX \`account_setup_tokens_updated_at_idx\` ON \`account_setup_tokens\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`account_setup_tokens_created_at_idx\` ON \`account_setup_tokens\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payment_credentials\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`provider\` text NOT NULL,
  	\`mode\` text NOT NULL,
  	\`status\` text DEFAULT 'current' NOT NULL,
  	\`source\` text DEFAULT 'cms',
  	\`public_key\` text,
  	\`secret_key_enc\` text,
  	\`webhook_secret_enc\` text,
  	\`key_hint\` text,
  	\`account_id\` text,
  	\`verified_at\` text,
  	\`last_test_at\` text,
  	\`last_test_ok\` integer,
  	\`last_test_message\` text,
  	\`created_by_email\` text,
  	\`superseded_at\` text,
  	\`retired_at\` text,
  	\`retired_by_email\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payment_credentials_provider_idx\` ON \`payment_credentials\` (\`provider\`);`)
  await db.run(sql`CREATE INDEX \`payment_credentials_mode_idx\` ON \`payment_credentials\` (\`mode\`);`)
  await db.run(sql`CREATE INDEX \`payment_credentials_status_idx\` ON \`payment_credentials\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`payment_credentials_updated_at_idx\` ON \`payment_credentials\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payment_credentials_created_at_idx\` ON \`payment_credentials\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payment_audit\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`action\` text NOT NULL,
  	\`actor\` text,
  	\`summary\` text NOT NULL,
  	\`details\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payment_audit_action_idx\` ON \`payment_audit\` (\`action\`);`)
  await db.run(sql`CREATE INDEX \`payment_audit_updated_at_idx\` ON \`payment_audit\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payment_audit_created_at_idx\` ON \`payment_audit\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payment_proofs\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order_number\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`url\` text,
  	\`thumbnail_u_r_l\` text,
  	\`filename\` text,
  	\`mime_type\` text,
  	\`filesize\` numeric,
  	\`width\` numeric,
  	\`height\` numeric,
  	\`focal_x\` numeric,
  	\`focal_y\` numeric
  );
  `)
  await db.run(sql`CREATE INDEX \`payment_proofs_order_number_idx\` ON \`payment_proofs\` (\`order_number\`);`)
  await db.run(sql`CREATE INDEX \`payment_proofs_updated_at_idx\` ON \`payment_proofs\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payment_proofs_created_at_idx\` ON \`payment_proofs\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`payment_proofs_filename_idx\` ON \`payment_proofs\` (\`filename\`);`)
  await db.run(sql`CREATE TABLE \`staff_tokens\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`token_hash\` text NOT NULL,
  	\`purpose\` text NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`expires_at\` text NOT NULL,
  	\`consumed_at\` text,
  	\`revoked_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`staff_tokens_token_hash_idx\` ON \`staff_tokens\` (\`token_hash\`);`)
  await db.run(sql`CREATE INDEX \`staff_tokens_user_idx\` ON \`staff_tokens\` (\`user_id\`);`)
  await db.run(sql`CREATE INDEX \`staff_tokens_updated_at_idx\` ON \`staff_tokens\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`staff_tokens_created_at_idx\` ON \`staff_tokens\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`staff_sessions\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`sid\` text NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`last_activity_at\` text NOT NULL,
  	\`revoked_at\` text,
  	\`permission_version\` numeric,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`staff_sessions_sid_idx\` ON \`staff_sessions\` (\`sid\`);`)
  await db.run(sql`CREATE INDEX \`staff_sessions_user_idx\` ON \`staff_sessions\` (\`user_id\`);`)
  await db.run(sql`CREATE INDEX \`staff_sessions_updated_at_idx\` ON \`staff_sessions\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`staff_sessions_created_at_idx\` ON \`staff_sessions\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`auth_throttle\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text NOT NULL,
  	\`kind\` text NOT NULL,
  	\`count\` numeric DEFAULT 0 NOT NULL,
  	\`window_start\` text,
  	\`cooldown_until\` text,
  	\`last_attempt_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`auth_throttle_key_idx\` ON \`auth_throttle\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`auth_throttle_updated_at_idx\` ON \`auth_throttle\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`auth_throttle_created_at_idx\` ON \`auth_throttle\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_kv\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text NOT NULL,
  	\`data\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`payload_kv_key_idx\` ON \`payload_kv\` (\`key\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`global_slug\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_global_slug_idx\` ON \`payload_locked_documents\` (\`global_slug\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_updated_at_idx\` ON \`payload_locked_documents\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_created_at_idx\` ON \`payload_locked_documents\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents_rels\` (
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
  await db.run(sql`CREATE TABLE \`payload_preferences\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text,
  	\`value\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_key_idx\` ON \`payload_preferences\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_updated_at_idx\` ON \`payload_preferences\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_created_at_idx\` ON \`payload_preferences\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_preferences_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	\`customers_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_preferences\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`customers_id\`) REFERENCES \`customers\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_order_idx\` ON \`payload_preferences_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_parent_idx\` ON \`payload_preferences_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_path_idx\` ON \`payload_preferences_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_users_id_idx\` ON \`payload_preferences_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_customers_id_idx\` ON \`payload_preferences_rels\` (\`customers_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_migrations\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`batch\` numeric,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_migrations_updated_at_idx\` ON \`payload_migrations\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_migrations_created_at_idx\` ON \`payload_migrations\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`site_settings_header_nav_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`url\` text NOT NULL,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_order_idx\` ON \`site_settings_header_nav_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_header_nav_links_parent_id_idx\` ON \`site_settings_header_nav_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`site_settings_footer_links\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`label\` text NOT NULL,
  	\`url\` text NOT NULL,
  	\`new_tab\` integer DEFAULT false,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`site_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_order_idx\` ON \`site_settings_footer_links\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`site_settings_footer_links_parent_id_idx\` ON \`site_settings_footer_links\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`site_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`brand_name\` text DEFAULT 'SATSUKI',
  	\`logo_id\` integer,
  	\`seo_title\` text DEFAULT 'SATSUKI — Embroidered unstitched salwar suit sets',
  	\`seo_description\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`header_bag_label\` text DEFAULT 'Bag',
  	\`header_show_button\` integer DEFAULT true,
  	\`header_button_label\` text DEFAULT 'Instagram',
  	\`header_button_url\` text DEFAULT 'https://www.instagram.com/satsuki.co',
  	\`header_button_new_tab\` integer DEFAULT true,
  	\`footer_tagline\` text DEFAULT 'Selected in Kerala',
  	\`theme_paper\` text DEFAULT '#f8f0e7',
  	\`theme_band\` text DEFAULT '#efe6db',
  	\`theme_ink\` text DEFAULT '#3f2a1c',
  	\`theme_muted\` text DEFAULT '#7b5e4d',
  	\`theme_brand\` text DEFAULT '#774b30',
  	\`text_shop_title\` text DEFAULT 'Collection One',
  	\`text_shop_empty\` text DEFAULT 'No pieces are available right now. Check back soon.',
  	\`text_add_to_bag\` text DEFAULT 'Add to bag',
  	\`text_added_to_bag\` text DEFAULT 'Added to bag',
  	\`text_sold_out\` text DEFAULT 'Sold out',
  	\`text_in_stock\` text DEFAULT 'In stock',
  	\`text_low_stock\` text DEFAULT 'Only {n} left',
  	\`text_product_note\` text DEFAULT 'Unstitched, ready to be tailored',
  	\`text_bag_link\` text DEFAULT 'View bag and checkout',
  	\`text_colour_label\` text DEFAULT 'Colour',
  	\`text_enlarge_image\` text DEFAULT 'Enlarge image',
  	\`text_close_image\` text DEFAULT 'Close',
  	\`text_previous_image\` text DEFAULT 'Previous photo',
  	\`text_next_image\` text DEFAULT 'Next photo',
  	\`text_cart_title\` text DEFAULT 'Your bag',
  	\`text_cart_empty\` text DEFAULT 'Your bag is empty.',
  	\`text_cart_empty_button\` text DEFAULT 'Browse the collection',
  	\`text_subtotal_label\` text DEFAULT 'Subtotal',
  	\`text_shipping_note\` text DEFAULT 'Review your order total before paying at checkout.',
  	\`text_checkout_button\` text DEFAULT 'Checkout',
  	\`text_checkout_busy\` text DEFAULT 'Redirecting to payment',
  	\`text_remove_label\` text DEFAULT 'Remove',
  	\`text_subscribe_joining\` text DEFAULT 'Joining',
  	\`text_subscribe_success\` text DEFAULT 'Thank you. We''ll email you about new pieces and restocks.',
  	\`text_subscribe_invalid\` text DEFAULT 'Enter a valid email address and try again.',
  	\`text_subscribe_error\` text DEFAULT 'Something went wrong. Please try again.',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`site_settings_logo_idx\` ON \`site_settings\` (\`logo_id\`);`)
  await db.run(sql`CREATE TABLE \`home_page\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`hero_image_id\` integer,
  	\`hero_eyebrow\` text DEFAULT '',
  	\`hero_heading\` text DEFAULT 'Collection One',
  	\`hero_subheading\` text DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	\`hero_button_label\` text DEFAULT 'Shop the collection',
  	\`hero_button_url\` text DEFAULT '/shop',
  	\`products_title\` text DEFAULT 'The Pieces',
  	\`products_show_count\` integer DEFAULT true,
  	\`products_count_label\` text DEFAULT 'styles',
  	\`products_limit\` numeric DEFAULT 8,
  	\`notify_show\` integer DEFAULT true,
  	\`notify_heading\` text DEFAULT 'New pieces and restocks',
  	\`notify_body\` text DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	\`notify_placeholder\` text DEFAULT 'Your email address',
  	\`notify_button_label\` text DEFAULT 'Join',
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`hero_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`home_page_hero_hero_image_idx\` ON \`home_page\` (\`hero_image_id\`);`)
  await db.run(sql`CREATE TABLE \`home_page_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`products_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`home_page\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`home_page_rels_order_idx\` ON \`home_page_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`home_page_rels_parent_idx\` ON \`home_page_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`home_page_rels_path_idx\` ON \`home_page_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`home_page_rels_products_id_idx\` ON \`home_page_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE TABLE \`email_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`provider\` text DEFAULT 'none',
  	\`sender_name\` text DEFAULT 'SATSUKI',
  	\`sender_email\` text,
  	\`reply_to\` text,
  	\`daily_limit\` numeric DEFAULT 400,
  	\`google_user\` text,
  	\`google_app_password\` text,
  	\`google_app_password_set\` integer DEFAULT false,
  	\`resend_api_key\` text,
  	\`resend_api_key_set\` integer DEFAULT false,
  	\`last_success_at\` text,
  	\`last_error\` text,
  	\`templates_order_received_subject\` text DEFAULT 'Your {brand} order {orderNumber}',
  	\`templates_order_received_body_guest\` text DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  Follow its progress any time with this private link:
  {trackingLink}
  
  Want all your orders in one place? Create an account here:
  {createAccountLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}',
  	\`templates_order_received_body_account\` text DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  Follow its progress any time after logging in:
  {accountOrderLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}',
  	\`templates_password_reset_subject\` text DEFAULT 'Reset your {brand} password',
  	\`templates_password_reset_body\` text DEFAULT 'Hi {name},
  
  We received a request to choose a new password for your account. Use this link to set one:
  {resetLink}
  
  The link works once and expires after an hour. If you did not ask for this, you can ignore this email.
  
  {brand}',
  	\`templates_verify_email_subject\` text DEFAULT 'Confirm your email for {brand}',
  	\`templates_verify_email_body\` text DEFAULT 'Hi {name},
  
  Please confirm your email address so we can keep your orders together:
  {verifyLink}
  
  The link is valid for 3 days.
  
  {brand}',
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`CREATE TABLE \`account_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`general_account_label\` text DEFAULT 'Account',
  	\`general_mask_private_link\` integer DEFAULT true,
  	\`general_contact_label\` text DEFAULT 'Message us on Instagram',
  	\`general_contact_url\` text DEFAULT 'https://www.instagram.com/satsuki.co',
  	\`tracking_title\` text DEFAULT 'Your order',
  	\`tracking_placed_on\` text DEFAULT 'Placed on',
  	\`tracking_step_placed\` text DEFAULT 'Order placed',
  	\`tracking_step_paid\` text DEFAULT 'Order processed',
  	\`tracking_step_packed\` text DEFAULT 'Packed',
  	\`tracking_step_shipped\` text DEFAULT 'Shipped',
  	\`tracking_status_processing\` text DEFAULT 'Order placed, processing',
  	\`tracking_processing_note\` text DEFAULT 'We are checking your payment. Your order will update here once it is confirmed.',
  	\`tracking_cancelled_reason_expired\` text DEFAULT 'The payment window closed before we received confirmation.',
  	\`tracking_cancelled_reason_failed\` text DEFAULT 'The payment could not be completed.',
  	\`tracking_step_delivered\` text DEFAULT 'Delivered',
  	\`tracking_status_cancelled\` text DEFAULT 'Cancelled',
  	\`tracking_status_refunded\` text DEFAULT 'Refunded',
  	\`tracking_items_title\` text DEFAULT 'Items',
  	\`tracking_quantity_label\` text DEFAULT 'Qty',
  	\`tracking_total_label\` text DEFAULT 'Total',
  	\`tracking_address_title\` text DEFAULT 'Delivery address',
  	\`tracking_courier_title\` text DEFAULT 'Delivery partner',
  	\`tracking_courier_name\` text DEFAULT 'Courier',
  	\`tracking_tracking_number\` text DEFAULT 'Tracking number',
  	\`tracking_tracking_link\` text DEFAULT 'Track with the courier',
  	\`tracking_no_courier_yet\` text DEFAULT 'Tracking details will appear here once your order is on its way.',
  	\`tracking_cancelled_notice\` text DEFAULT 'This order was cancelled. If you have any questions, we are happy to help.',
  	\`tracking_refunded_notice\` text DEFAULT 'This order was refunded.',
  	\`tracking_cancelled_contact_text\` text DEFAULT 'Questions about this order?',
  	\`tracking_help_text\` text DEFAULT 'Need help with this order?',
  	\`tracking_masked_note\` text DEFAULT 'Some personal details are hidden on this page. Log in to see them in full.',
  	\`tracking_create_account_title\` text DEFAULT 'Keep all your orders in one place',
  	\`tracking_create_account_text\` text DEFAULT 'Create an account to see every order you place with us.',
  	\`tracking_create_account_button\` text DEFAULT 'Create an account',
  	\`tracking_account_exists_text\` text DEFAULT 'You have an account with us. Log in to see all your orders.',
  	\`tracking_login_button\` text DEFAULT 'Log in',
  	\`login_title\` text DEFAULT 'Log in',
  	\`login_email_label\` text DEFAULT 'Email',
  	\`login_password_label\` text DEFAULT 'Password',
  	\`login_button\` text DEFAULT 'Log in',
  	\`login_busy\` text DEFAULT 'Logging in',
  	\`login_forgot_link\` text DEFAULT 'Forgot your password?',
  	\`login_register_prompt\` text DEFAULT 'New here?',
  	\`login_register_link\` text DEFAULT 'Create an account',
  	\`login_error\` text DEFAULT 'Email or password is incorrect.',
  	\`login_locked\` text DEFAULT 'Too many attempts. Please try again in a few minutes.',
  	\`register_title\` text DEFAULT 'Create an account',
  	\`register_name_label\` text DEFAULT 'Name',
  	\`register_email_label\` text DEFAULT 'Email',
  	\`register_phone_label\` text DEFAULT 'Phone (optional)',
  	\`register_password_label\` text DEFAULT 'Password',
  	\`register_password_hint\` text DEFAULT 'At least 8 characters',
  	\`register_button\` text DEFAULT 'Create account',
  	\`register_busy\` text DEFAULT 'Creating account',
  	\`register_login_prompt\` text DEFAULT 'Already have an account?',
  	\`register_login_link\` text DEFAULT 'Log in',
  	\`register_from_order_intro\` text DEFAULT 'Your details from order {orderNumber} are filled in. Just choose a password.',
  	\`register_exists\` text DEFAULT 'An account with this email already exists. Please log in instead.',
  	\`register_weak_password\` text DEFAULT 'Choose a password with at least 8 characters.',
  	\`register_invalid\` text DEFAULT 'Please check your details and try again.',
  	\`forgot_title\` text DEFAULT 'Forgot your password?',
  	\`forgot_intro\` text DEFAULT 'Enter your email and we will send you a link to choose a new one.',
  	\`forgot_email_label\` text DEFAULT 'Email',
  	\`forgot_button\` text DEFAULT 'Send reset link',
  	\`forgot_busy\` text DEFAULT 'Sending',
  	\`forgot_sent\` text DEFAULT 'If an account exists for that email, a reset link is on its way.',
  	\`forgot_back_to_login\` text DEFAULT 'Back to log in',
  	\`reset_title\` text DEFAULT 'Choose a new password',
  	\`reset_password_label\` text DEFAULT 'New password',
  	\`reset_password_hint\` text DEFAULT 'At least 8 characters',
  	\`reset_button\` text DEFAULT 'Save password',
  	\`reset_busy\` text DEFAULT 'Saving',
  	\`reset_invalid_link\` text DEFAULT 'This reset link has expired or was already used. Please request a new one.',
  	\`reset_weak_password\` text DEFAULT 'Choose a password with at least 8 characters.',
  	\`reset_request_new\` text DEFAULT 'Request a new link',
  	\`verify_success_title\` text DEFAULT 'Email confirmed',
  	\`verify_success_text\` text DEFAULT 'Thank you. Your email address is confirmed and your earlier orders are now in your account.',
  	\`verify_fail_title\` text DEFAULT 'Link not valid',
  	\`verify_fail_text\` text DEFAULT 'This link has expired or is not valid. Log in and ask for a new one from your account page.',
  	\`verify_continue\` text DEFAULT 'Go to your account',
  	\`account_title\` text DEFAULT 'Your account',
  	\`account_orders_title\` text DEFAULT 'Your orders',
  	\`account_no_orders\` text DEFAULT 'You have no orders yet.',
  	\`account_view_order\` text DEFAULT 'View order',
  	\`account_logout\` text DEFAULT 'Log out',
  	\`account_unverified_notice\` text DEFAULT 'Please confirm your email address using the link we sent you.',
  	\`account_resend_verification\` text DEFAULT 'Send the link again',
  	\`account_resend_done\` text DEFAULT 'We have sent you a new link.',
  	\`account_email_problem\` text DEFAULT 'We could not send an email just now. Please try again later or contact us.',
  	\`confirm_title\` text DEFAULT 'Thank you.',
  	\`confirm_body\` text DEFAULT 'Your order is placed and your payment went through. There is nothing more you need to do.',
  	\`confirm_order_number_label\` text DEFAULT 'Order number',
  	\`confirm_link_intro\` text DEFAULT 'Follow your order any time with this private link:',
  	\`confirm_copy\` text DEFAULT 'Copy link',
  	\`confirm_copied\` text DEFAULT 'Copied',
  	\`confirm_share\` text DEFAULT 'Share on WhatsApp',
  	\`confirm_processing\` text DEFAULT 'We are finalising your order. This page updates by itself.',
  	\`confirm_account_title\` text DEFAULT 'Keep your orders in one place',
  	\`confirm_account_text\` text DEFAULT 'Create an account to see every order in one place.',
  	\`confirm_account_button\` text DEFAULT 'Create an account',
  	\`confirm_view_order\` text DEFAULT 'View your order',
  	\`confirm_continue\` text DEFAULT 'Keep browsing',
  	\`reminder_title\` text DEFAULT 'Your order is waiting',
  	\`reminder_body\` text DEFAULT 'You started an order and have not finished paying yet. Continue where you left off to keep your items.',
  	\`reminder_order_label\` text DEFAULT 'Order',
  	\`reminder_time_label\` text DEFAULT 'Time left',
  	\`reminder_button\` text DEFAULT 'Continue to payment',
  	\`reminder_cancelled_line\` text DEFAULT 'You went back before paying. Your items are still held for you for a little while.',
  	\`reminder_ended_line\` text DEFAULT 'That payment page has closed, so the items went back on the shelf. Your bag is still here if you would like to try again.',
  	\`reminder_retry_line\` text DEFAULT 'We could not reopen the payment page just now. Please try again in a moment.',
  	\`updated_at\` text,
  	\`created_at\` text
  );
  `)
  await db.run(sql`CREATE TABLE \`payment_settings_method_order\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`method\` text NOT NULL,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`payment_settings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payment_settings_method_order_order_idx\` ON \`payment_settings_method_order\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`payment_settings_method_order_parent_id_idx\` ON \`payment_settings_method_order\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`payment_settings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`payments_enabled\` integer DEFAULT true,
  	\`active_online_provider\` text DEFAULT 'stripe',
  	\`legacy_env_checkout\` integer DEFAULT true,
  	\`unavailable_heading\` text DEFAULT 'Checkout temporarily unavailable',
  	\`unavailable_message\` text DEFAULT 'We are currently unable to accept payments. Please try again later.',
  	\`show_contact_button\` integer DEFAULT true,
  	\`contact_button_label\` text DEFAULT 'Contact Us',
  	\`contact_button_url\` text,
  	\`upi_page_heading\` text DEFAULT 'Pay with UPI',
  	\`upi_page_scan_help\` text DEFAULT 'Scan this QR code with any UPI app. The amount and order number are already filled in.',
  	\`upi_page_open_app_label\` text DEFAULT 'Open my UPI app',
  	\`upi_page_reference_label\` text DEFAULT 'UPI transaction ID (UTR)',
  	\`upi_page_reference_help\` text DEFAULT 'After paying, open the payment details in your UPI app and enter the 12-digit UPI transaction ID (also called UTR or reference number). In Google Pay use the "UPI transaction ID", not the "Google transaction ID".',
  	\`upi_page_submit_label\` text DEFAULT 'I have paid',
  	\`upi_page_received_heading\` text DEFAULT 'Payment reference received',
  	\`upi_page_received_body\` text DEFAULT 'We will confirm your order once we see the payment in our bank account. This can take some time.',
  	\`upi_page_expired_note\` text DEFAULT 'This payment window has ended. If you already paid, contact us with your order number.',
  	\`checkout_text_legend\` text DEFAULT 'Payment method',
  	\`checkout_text_coming_soon\` text DEFAULT 'Coming soon',
  	\`checkout_text_preview_note\` text DEFAULT 'Preview only. This method cannot take payment yet.',
  	\`checkout_text_loading\` text DEFAULT 'Checking payment options',
  	\`checkout_text_load_failed\` text DEFAULT 'We could not check payment options. Please try again.',
  	\`checkout_text_method_changed\` text DEFAULT 'The payment method you chose is no longer available. Please choose another.',
  	\`configure_method\` text DEFAULT 'stripe',
  	\`stripe_enabled\` integer DEFAULT true,
  	\`stripe_display_enabled\` integer DEFAULT true,
  	\`stripe_label\` text DEFAULT 'Card, UPI and net banking',
  	\`stripe_description\` text DEFAULT 'Pay securely on Stripe.',
  	\`stripe_mode\` text DEFAULT 'test',
  	\`stripe_live_confirm\` text,
  	\`stripe_test_secret_key\` text,
  	\`stripe_test_secret_key_set\` integer DEFAULT false,
  	\`stripe_test_webhook_secret\` text,
  	\`stripe_test_webhook_secret_set\` integer DEFAULT false,
  	\`stripe_test_revision_id\` numeric,
  	\`stripe_test_clear\` integer DEFAULT false,
  	\`stripe_test_clear_confirm\` text,
  	\`stripe_live_secret_key\` text,
  	\`stripe_live_secret_key_set\` integer DEFAULT false,
  	\`stripe_live_webhook_secret\` text,
  	\`stripe_live_webhook_secret_set\` integer DEFAULT false,
  	\`stripe_live_revision_id\` numeric,
  	\`stripe_live_clear\` integer DEFAULT false,
  	\`stripe_live_clear_confirm\` text,
  	\`razorpay_enabled\` integer DEFAULT false,
  	\`razorpay_display_enabled\` integer DEFAULT false,
  	\`razorpay_label\` text DEFAULT 'Razorpay',
  	\`razorpay_description\` text DEFAULT 'Cards, UPI and net banking through Razorpay.',
  	\`razorpay_mode\` text DEFAULT 'test',
  	\`razorpay_test_public_key\` text,
  	\`razorpay_test_public_key_set\` integer DEFAULT false,
  	\`razorpay_test_secret_key\` text,
  	\`razorpay_test_secret_key_set\` integer DEFAULT false,
  	\`razorpay_test_webhook_secret\` text,
  	\`razorpay_test_webhook_secret_set\` integer DEFAULT false,
  	\`razorpay_test_revision_id\` numeric,
  	\`razorpay_test_clear\` integer DEFAULT false,
  	\`razorpay_test_clear_confirm\` text,
  	\`razorpay_live_public_key\` text,
  	\`razorpay_live_public_key_set\` integer DEFAULT false,
  	\`razorpay_live_secret_key\` text,
  	\`razorpay_live_secret_key_set\` integer DEFAULT false,
  	\`razorpay_live_webhook_secret\` text,
  	\`razorpay_live_webhook_secret_set\` integer DEFAULT false,
  	\`razorpay_live_revision_id\` numeric,
  	\`razorpay_live_clear\` integer DEFAULT false,
  	\`razorpay_live_clear_confirm\` text,
  	\`upi_enabled\` integer DEFAULT false,
  	\`upi_display_enabled\` integer DEFAULT false,
  	\`upi_label\` text DEFAULT 'Pay by UPI QR',
  	\`upi_description\` text DEFAULT 'Scan a QR code with any UPI app.',
  	\`upi_payee_name\` text,
  	\`upi_upi_id\` text,
  	\`upi_qr_image_id\` integer,
  	\`upi_instructions\` text,
  	\`upi_proof_mode\` text DEFAULT 'optional',
  	\`upi_pay_hold_minutes\` numeric DEFAULT 30,
  	\`upi_verify_hold_hours\` numeric DEFAULT 24,
  	\`updated_at\` text,
  	\`created_at\` text,
  	FOREIGN KEY (\`upi_qr_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`payment_settings_upi_upi_qr_image_idx\` ON \`payment_settings\` (\`upi_qr_image_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`users_role_history\`;`)
  await db.run(sql`DROP TABLE \`users_sessions\`;`)
  await db.run(sql`DROP TABLE \`users\`;`)
  await db.run(sql`DROP TABLE \`media\`;`)
  await db.run(sql`DROP TABLE \`products_variants\`;`)
  await db.run(sql`DROP TABLE \`products_details\`;`)
  await db.run(sql`DROP TABLE \`products\`;`)
  await db.run(sql`DROP TABLE \`products_rels\`;`)
  await db.run(sql`DROP TABLE \`orders_items\`;`)
  await db.run(sql`DROP TABLE \`orders_status_history\`;`)
  await db.run(sql`DROP TABLE \`orders\`;`)
  await db.run(sql`DROP TABLE \`subscribers\`;`)
  await db.run(sql`DROP TABLE \`customers_sessions\`;`)
  await db.run(sql`DROP TABLE \`customers\`;`)
  await db.run(sql`DROP TABLE \`email_log\`;`)
  await db.run(sql`DROP TABLE \`account_setup_tokens\`;`)
  await db.run(sql`DROP TABLE \`payment_credentials\`;`)
  await db.run(sql`DROP TABLE \`payment_audit\`;`)
  await db.run(sql`DROP TABLE \`payment_proofs\`;`)
  await db.run(sql`DROP TABLE \`staff_tokens\`;`)
  await db.run(sql`DROP TABLE \`staff_sessions\`;`)
  await db.run(sql`DROP TABLE \`auth_throttle\`;`)
  await db.run(sql`DROP TABLE \`payload_kv\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_migrations\`;`)
  await db.run(sql`DROP TABLE \`site_settings_header_nav_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings_footer_links\`;`)
  await db.run(sql`DROP TABLE \`site_settings\`;`)
  await db.run(sql`DROP TABLE \`home_page\`;`)
  await db.run(sql`DROP TABLE \`home_page_rels\`;`)
  await db.run(sql`DROP TABLE \`email_settings\`;`)
  await db.run(sql`DROP TABLE \`account_settings\`;`)
  await db.run(sql`DROP TABLE \`payment_settings_method_order\`;`)
  await db.run(sql`DROP TABLE \`payment_settings\`;`)
}
