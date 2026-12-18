import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_users_role" AS ENUM('superAdmin', 'storeManager', 'financeManager', 'orderManager', 'contentManager', 'admin', 'finance');
  CREATE TYPE "public"."enum_users_status" AS ENUM('active', 'inactive');
  CREATE TYPE "public"."enum_users_onboarding_state" AS ENUM('complete', 'pending');
  CREATE TYPE "public"."enum_products_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum_orders_status" AS ENUM('awaiting_payment', 'paid', 'packed', 'shipped', 'delivered', 'cancelled', 'expired', 'payment_failed', 'refunded');
  CREATE TYPE "public"."enum_orders_payment_method" AS ENUM('stripe', 'razorpay', 'upi_qr');
  CREATE TYPE "public"."enum_orders_payment_provider" AS ENUM('stripe', 'razorpay', 'upi_qr');
  CREATE TYPE "public"."enum_orders_payment_mode" AS ENUM('test', 'live');
  CREATE TYPE "public"."enum_orders_confirmed_via" AS ENUM('automatic', 'manual');
  CREATE TYPE "public"."enum_orders_customer_type" AS ENUM('guest', 'account');
  CREATE TYPE "public"."enum_customers_account_origin" AS ENUM('self_registered', 'order_opt_in');
  CREATE TYPE "public"."enum_email_log_status" AS ENUM('sent', 'failed');
  CREATE TYPE "public"."enum_email_outbox_state" AS ENUM('pending', 'processing', 'retry_scheduled', 'on_hold', 'accepted', 'failed', 'exhausted', 'cancelled');
  CREATE TYPE "public"."enum_email_outbox_last_failure" AS ENUM('transient', 'permanent', 'ambiguous', 'config');
  CREATE TYPE "public"."enum_staff_notifications_type" AS ENUM('upi_reference_submitted', 'upi_proof_uploaded', 'order_needs_review', 'email_delivery_failed');
  CREATE TYPE "public"."enum_account_setup_tokens_purpose" AS ENUM('email_setup', 'browser_setup');
  CREATE TYPE "public"."enum_payment_credentials_provider" AS ENUM('stripe', 'razorpay');
  CREATE TYPE "public"."enum_payment_credentials_mode" AS ENUM('test', 'live');
  CREATE TYPE "public"."enum_payment_credentials_status" AS ENUM('current', 'superseded', 'retired');
  CREATE TYPE "public"."enum_payment_credentials_source" AS ENUM('cms', 'env_import');
  CREATE TYPE "public"."enum_staff_tokens_purpose" AS ENUM('staff_invite', 'staff_reset');
  CREATE TYPE "public"."enum_auth_throttle_kind" AS ENUM('account', 'ip', 'reset-email', 'reset-ip', 'cust-forgot-email', 'cust-forgot-ip', 'cust-register-ip', 'cust-setup-ip');
  CREATE TYPE "public"."enum_email_settings_provider" AS ENUM('none', 'google', 'resend');
  CREATE TYPE "public"."enum_payment_settings_method_order_method" AS ENUM('upi_qr', 'stripe', 'razorpay');
  CREATE TYPE "public"."enum_payment_settings_active_online_provider" AS ENUM('none', 'stripe', 'razorpay');
  CREATE TYPE "public"."enum_payment_settings_configure_method" AS ENUM('stripe', 'razorpay', 'upi_qr');
  CREATE TYPE "public"."enum_payment_settings_stripe_mode" AS ENUM('test', 'live');
  CREATE TYPE "public"."enum_payment_settings_razorpay_mode" AS ENUM('test', 'live');
  CREATE TYPE "public"."enum_payment_settings_upi_proof_mode" AS ENUM('off', 'optional', 'required');
  CREATE TABLE "users_role_history" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"role" varchar,
  	"at" timestamp(3) with time zone,
  	"by" varchar,
  	"reason" varchar
  );
  
  CREATE TABLE "users_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  CREATE TABLE "users" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"phone" varchar,
  	"photo_id" integer,
  	"role" "enum_users_role",
  	"designation" varchar,
  	"status" "enum_users_status" DEFAULT 'active',
  	"onboarding_state" "enum_users_onboarding_state" DEFAULT 'complete',
  	"must_change_password" boolean DEFAULT false,
  	"temp_password_expires_at" timestamp(3) with time zone,
  	"temp_password_fingerprint" varchar,
  	"is_emergency" boolean DEFAULT false,
  	"permission_version" numeric DEFAULT 0,
  	"created_by_id" integer,
  	"last_login_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "media" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"alt" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric,
  	"sizes_thumb_url" varchar,
  	"sizes_thumb_width" numeric,
  	"sizes_thumb_height" numeric,
  	"sizes_thumb_mime_type" varchar,
  	"sizes_thumb_filesize" numeric,
  	"sizes_thumb_filename" varchar,
  	"sizes_card_url" varchar,
  	"sizes_card_width" numeric,
  	"sizes_card_height" numeric,
  	"sizes_card_mime_type" varchar,
  	"sizes_card_filesize" numeric,
  	"sizes_card_filename" varchar
  );
  
  CREATE TABLE "products_variants" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"hex" varchar NOT NULL,
  	"stock" numeric DEFAULT 0 NOT NULL
  );
  
  CREATE TABLE "products_details" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"value" varchar NOT NULL
  );
  
  CREATE TABLE "products" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"title" varchar NOT NULL,
  	"slug" varchar,
  	"status" "enum_products_status" DEFAULT 'draft',
  	"colour" varchar,
  	"tagline" varchar,
  	"price" numeric NOT NULL,
  	"compare_at_price" numeric,
  	"stock" numeric DEFAULT 0,
  	"description" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "products_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "orders_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"product_id" integer,
  	"title" varchar NOT NULL,
  	"variant" varchar,
  	"variant_id" varchar,
  	"price" numeric NOT NULL,
  	"quantity" numeric NOT NULL
  );
  
  CREATE TABLE "orders_status_history" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"status" varchar,
  	"at" timestamp(3) with time zone,
  	"by" varchar
  );
  
  CREATE TABLE "orders" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order_number" varchar NOT NULL,
  	"status" "enum_orders_status" DEFAULT 'awaiting_payment',
  	"needs_review" boolean DEFAULT false,
  	"review_note" varchar,
  	"customer_name" varchar,
  	"customer_email" varchar,
  	"customer_phone" varchar,
  	"total" numeric NOT NULL,
  	"shipping_address_line1" varchar,
  	"shipping_address_line2" varchar,
  	"shipping_address_city" varchar,
  	"shipping_address_state" varchar,
  	"shipping_address_postal_code" varchar,
  	"shipping_address_country" varchar,
  	"tracking_number" varchar,
  	"payment_method" "enum_orders_payment_method" DEFAULT 'stripe',
  	"payment_provider" "enum_orders_payment_provider",
  	"payment_mode" "enum_orders_payment_mode",
  	"payment_revision" numeric,
  	"upi_reference" varchar,
  	"upi_proof_id" integer,
  	"upi_reference_at" timestamp(3) with time zone,
  	"upi_attempts" numeric DEFAULT 0,
  	"amount_paid" numeric,
  	"paid_at" timestamp(3) with time zone,
  	"stripe_session_id" varchar,
  	"stripe_payment_intent_id" varchar,
  	"confirmed_via" "enum_orders_confirmed_via",
  	"confirmed_by_id" integer,
  	"confirmed_at" timestamp(3) with time zone,
  	"payment_response" jsonb,
  	"stock_reserved" boolean DEFAULT false,
  	"stock_released_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone,
  	"started_by_customer_id" integer,
  	"customer_id" integer,
  	"customer_type" "enum_orders_customer_type" DEFAULT 'guest',
  	"account_opt_in" boolean DEFAULT false,
  	"account_opt_in_at" timestamp(3) with time zone,
  	"account_opt_in_handled_at" timestamp(3) with time zone,
  	"courier_name" varchar,
  	"tracking_url" varchar,
  	"dispatched_at" timestamp(3) with time zone,
  	"link_version" numeric DEFAULT 1,
  	"order_received_email_at" timestamp(3) with time zone,
  	"receipt_claimed_at" timestamp(3) with time zone,
  	"receipt_attempts" numeric DEFAULT 0,
  	"receipt_last_failure" varchar,
  	"receipt_next_attempt_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "subscribers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"email" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "customers_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  CREATE TABLE "customers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"phone" varchar,
  	"email_verified" boolean DEFAULT false,
  	"password_set" boolean DEFAULT true,
  	"account_origin" "enum_customers_account_origin" DEFAULT 'self_registered',
  	"setup_completed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "email_log" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"to" varchar,
  	"kind" varchar,
  	"provider" varchar,
  	"status" "enum_email_log_status",
  	"error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "email_outbox" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"idempotency_key" varchar NOT NULL,
  	"kind" varchar NOT NULL,
  	"to" varchar NOT NULL,
  	"ref" jsonb,
  	"state" "enum_email_outbox_state" DEFAULT 'pending' NOT NULL,
  	"attempts" numeric DEFAULT 0,
  	"max_attempts" numeric DEFAULT 6,
  	"ambiguous_count" numeric DEFAULT 0,
  	"possibly_sent" boolean DEFAULT false,
  	"next_attempt_at" timestamp(3) with time zone NOT NULL,
  	"lock_token" varchar,
  	"locked_until" timestamp(3) with time zone,
  	"last_attempt_at" timestamp(3) with time zone,
  	"accepted_at" timestamp(3) with time zone,
  	"last_failure" "enum_email_outbox_last_failure",
  	"held_since" timestamp(3) with time zone,
  	"manual_resends" numeric DEFAULT 0,
  	"last_resend_by" varchar,
  	"last_resend_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "staff_notifications" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"type" "enum_staff_notifications_type" NOT NULL,
  	"dedupe_key" varchar NOT NULL,
  	"order_id" numeric,
  	"order_number" varchar,
  	"count" numeric DEFAULT 1,
  	"group_key" varchar,
  	"closed" boolean DEFAULT false,
  	"last_event_at" timestamp(3) with time zone,
  	"seen" jsonb,
  	"meta" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "staff_notification_reads" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"user_id" varchar NOT NULL,
  	"notification_id" varchar NOT NULL,
  	"read_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "account_setup_tokens" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"purpose" "enum_account_setup_tokens_purpose" NOT NULL,
  	"customer_id" integer NOT NULL,
  	"order_id" integer NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"consumed_at" timestamp(3) with time zone,
  	"revoked_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payment_credentials" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum_payment_credentials_provider" NOT NULL,
  	"mode" "enum_payment_credentials_mode" NOT NULL,
  	"status" "enum_payment_credentials_status" DEFAULT 'current' NOT NULL,
  	"source" "enum_payment_credentials_source" DEFAULT 'cms',
  	"public_key" varchar,
  	"secret_key_enc" varchar,
  	"webhook_secret_enc" varchar,
  	"key_hint" varchar,
  	"account_id" varchar,
  	"verified_at" timestamp(3) with time zone,
  	"last_test_at" timestamp(3) with time zone,
  	"last_test_ok" boolean,
  	"last_test_message" varchar,
  	"created_by_email" varchar,
  	"superseded_at" timestamp(3) with time zone,
  	"retired_at" timestamp(3) with time zone,
  	"retired_by_email" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payment_audit" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"action" varchar NOT NULL,
  	"actor" varchar,
  	"summary" varchar NOT NULL,
  	"details" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payment_proofs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order_number" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "staff_tokens" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"purpose" "enum_staff_tokens_purpose" NOT NULL,
  	"user_id" integer NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"consumed_at" timestamp(3) with time zone,
  	"revoked_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "staff_sessions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"sid" varchar NOT NULL,
  	"user_id" integer NOT NULL,
  	"last_activity_at" timestamp(3) with time zone NOT NULL,
  	"revoked_at" timestamp(3) with time zone,
  	"permission_version" numeric,
  	"role_config_version" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "auth_throttle" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"kind" "enum_auth_throttle_kind" NOT NULL,
  	"count" numeric DEFAULT 0 NOT NULL,
  	"window_start" timestamp(3) with time zone,
  	"cooldown_until" timestamp(3) with time zone,
  	"last_attempt_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "audit_log" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"event_id" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"correlation_id" varchar NOT NULL,
  	"category" varchar NOT NULL,
  	"action" varchar NOT NULL,
  	"outcome" varchar NOT NULL,
  	"severity" varchar NOT NULL,
  	"retention_class" varchar NOT NULL,
  	"actor_id" varchar,
  	"actor_kind" varchar NOT NULL,
  	"actor_role" varchar,
  	"actor_name" varchar,
  	"permission_version" numeric,
  	"resource_type" varchar,
  	"resource_id" varchar,
  	"reason" varchar,
  	"before" jsonb,
  	"after" jsonb,
  	"ip" varchar,
  	"user_agent" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "role_config_versions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"role" varchar NOT NULL,
  	"version" numeric NOT NULL,
  	"previous_grants" jsonb NOT NULL,
  	"grants" jsonb NOT NULL,
  	"operation" varchar NOT NULL,
  	"restored_from_version" numeric,
  	"reason" varchar NOT NULL,
  	"actor_id" varchar NOT NULL,
  	"actor_name" varchar,
  	"at" timestamp(3) with time zone NOT NULL,
  	"audit_event_id" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "role_config_drafts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"role" varchar NOT NULL,
  	"base_version" numeric NOT NULL,
  	"revision" numeric NOT NULL,
  	"grants" jsonb,
  	"discarded" boolean DEFAULT false,
  	"actor_id" varchar NOT NULL,
  	"at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_kv" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"data" jsonb NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"global_slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_locked_documents_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer,
  	"media_id" integer,
  	"products_id" integer,
  	"orders_id" integer,
  	"subscribers_id" integer,
  	"customers_id" integer,
  	"email_log_id" integer,
  	"email_outbox_id" integer,
  	"staff_notifications_id" integer,
  	"staff_notification_reads_id" integer,
  	"account_setup_tokens_id" integer,
  	"payment_credentials_id" integer,
  	"payment_audit_id" integer,
  	"payment_proofs_id" integer,
  	"staff_tokens_id" integer,
  	"staff_sessions_id" integer,
  	"auth_throttle_id" integer,
  	"audit_log_id" integer,
  	"role_config_versions_id" integer,
  	"role_config_drafts_id" integer
  );
  
  CREATE TABLE "payload_preferences" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"value" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload_preferences_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer,
  	"customers_id" integer
  );
  
  CREATE TABLE "payload_migrations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"batch" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "site_settings_header_nav_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"new_tab" boolean DEFAULT false
  );
  
  CREATE TABLE "site_settings_footer_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"url" varchar NOT NULL,
  	"new_tab" boolean DEFAULT false
  );
  
  CREATE TABLE "site_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"brand_name" varchar DEFAULT 'SATSUKI',
  	"logo_id" integer,
  	"seo_title" varchar DEFAULT 'SATSUKI — Embroidered unstitched salwar suit sets',
  	"seo_description" varchar DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	"header_bag_label" varchar DEFAULT 'Bag',
  	"header_show_button" boolean DEFAULT true,
  	"header_button_label" varchar DEFAULT 'Instagram',
  	"header_button_url" varchar DEFAULT 'https://www.instagram.com/satsuki.co',
  	"header_button_new_tab" boolean DEFAULT true,
  	"footer_tagline" varchar DEFAULT 'Selected in Kerala',
  	"theme_paper" varchar DEFAULT '#f8f0e7',
  	"theme_band" varchar DEFAULT '#efe6db',
  	"theme_ink" varchar DEFAULT '#3f2a1c',
  	"theme_muted" varchar DEFAULT '#7b5e4d',
  	"theme_brand" varchar DEFAULT '#774b30',
  	"text_shop_title" varchar DEFAULT 'Collection One',
  	"text_shop_empty" varchar DEFAULT 'No pieces are available right now. Check back soon.',
  	"text_add_to_bag" varchar DEFAULT 'Add to bag',
  	"text_added_to_bag" varchar DEFAULT 'Added to bag',
  	"text_sold_out" varchar DEFAULT 'Sold out',
  	"text_in_stock" varchar DEFAULT 'In stock',
  	"text_low_stock" varchar DEFAULT 'Only {n} left',
  	"text_product_note" varchar DEFAULT 'Unstitched, ready to be tailored',
  	"text_bag_link" varchar DEFAULT 'View bag and checkout',
  	"text_colour_label" varchar DEFAULT 'Colour',
  	"text_enlarge_image" varchar DEFAULT 'Enlarge image',
  	"text_close_image" varchar DEFAULT 'Close',
  	"text_previous_image" varchar DEFAULT 'Previous photo',
  	"text_next_image" varchar DEFAULT 'Next photo',
  	"text_cart_title" varchar DEFAULT 'Your bag',
  	"text_cart_empty" varchar DEFAULT 'Your bag is empty.',
  	"text_cart_empty_button" varchar DEFAULT 'Browse the collection',
  	"text_subtotal_label" varchar DEFAULT 'Subtotal',
  	"text_shipping_note" varchar DEFAULT 'Review your order total before paying at checkout.',
  	"text_checkout_button" varchar DEFAULT 'Checkout',
  	"text_checkout_busy" varchar DEFAULT 'Redirecting to payment',
  	"text_remove_label" varchar DEFAULT 'Remove',
  	"text_cart_account_opt_in_label" varchar DEFAULT 'Create an account for faster access to your orders',
  	"text_cart_account_opt_in_description" varchar DEFAULT 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.',
  	"text_subscribe_joining" varchar DEFAULT 'Joining',
  	"text_subscribe_success" varchar DEFAULT 'Thank you. We''ll email you about new pieces and restocks.',
  	"text_subscribe_invalid" varchar DEFAULT 'Enter a valid email address and try again.',
  	"text_subscribe_error" varchar DEFAULT 'Something went wrong. Please try again.',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "home_page" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"hero_image_id" integer,
  	"hero_eyebrow" varchar DEFAULT '',
  	"hero_heading" varchar DEFAULT 'Collection One',
  	"hero_subheading" varchar DEFAULT 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  	"hero_button_label" varchar DEFAULT 'Shop the collection',
  	"hero_button_url" varchar DEFAULT '/shop',
  	"products_title" varchar DEFAULT 'The Pieces',
  	"products_show_count" boolean DEFAULT true,
  	"products_count_label" varchar DEFAULT 'styles',
  	"products_limit" numeric DEFAULT 8,
  	"notify_show" boolean DEFAULT true,
  	"notify_heading" varchar DEFAULT 'New pieces and restocks',
  	"notify_body" varchar DEFAULT 'Leave your email and we''ll let you know when new suit sets arrive or a sold-out piece returns.',
  	"notify_placeholder" varchar DEFAULT 'Your email address',
  	"notify_button_label" varchar DEFAULT 'Join',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "home_page_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"products_id" integer
  );
  
  CREATE TABLE "email_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"provider" "enum_email_settings_provider" DEFAULT 'none',
  	"sender_name" varchar DEFAULT 'SATSUKI',
  	"sender_email" varchar,
  	"reply_to" varchar,
  	"daily_limit" numeric DEFAULT 400,
  	"google_user" varchar,
  	"google_app_password" varchar,
  	"google_app_password_set" boolean DEFAULT false,
  	"resend_api_key" varchar,
  	"resend_api_key_set" boolean DEFAULT false,
  	"last_success_at" timestamp(3) with time zone,
  	"last_error" varchar,
  	"templates_order_received_subject" varchar DEFAULT 'Your {brand} order {orderNumber}',
  	"templates_order_received_body_guest" varchar DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  Follow its progress any time with this private link:
  {trackingLink}
  
  Want all your orders in one place? Create an account here:
  {createAccountLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}',
  	"templates_order_received_body_setup" varchar DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  You asked us to create an account for you. Choose your password here to finish setting it up:
  {setupLink}
  
  The link works once and expires after 24 hours. Until you choose a password nobody can sign in to the account.
  
  You can also follow your order any time with this private link:
  {trackingLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}',
  	"templates_order_received_body_account" varchar DEFAULT 'Hi {name},
  
  Thank you for your order {orderNumber}. It is placed, and there is nothing more you need to do.
  
  Follow its progress any time after logging in:
  {accountOrderLink}
  
  We will email you again as your order moves along.
  
  With thanks,
  {brand}',
  	"templates_password_reset_subject" varchar DEFAULT 'Reset your {brand} password',
  	"templates_password_reset_body" varchar DEFAULT 'Hi {name},
  
  We received a request to choose a new password for your account. Use this link to set one:
  {resetLink}
  
  The link works once and expires after an hour. If you did not ask for this, you can ignore this email.
  
  {brand}',
  	"templates_verify_email_subject" varchar DEFAULT 'Confirm your email for {brand}',
  	"templates_verify_email_body" varchar DEFAULT 'Hi {name},
  
  Please confirm your email address so we can keep your orders together:
  {verifyLink}
  
  The link is valid for 3 days.
  
  {brand}',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "account_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"general_account_label" varchar DEFAULT 'Account',
  	"general_mask_private_link" boolean DEFAULT true,
  	"general_contact_label" varchar DEFAULT 'Message us on Instagram',
  	"general_contact_url" varchar DEFAULT 'https://www.instagram.com/satsuki.co',
  	"tracking_title" varchar DEFAULT 'Your order',
  	"tracking_placed_on" varchar DEFAULT 'Placed on',
  	"tracking_step_placed" varchar DEFAULT 'Order placed',
  	"tracking_step_paid" varchar DEFAULT 'Order processed',
  	"tracking_step_packed" varchar DEFAULT 'Packed',
  	"tracking_step_shipped" varchar DEFAULT 'Shipped',
  	"tracking_status_processing" varchar DEFAULT 'Order placed, processing',
  	"tracking_processing_note" varchar DEFAULT 'We are checking your payment. Your order will update here once it is confirmed.',
  	"tracking_cancelled_reason_expired" varchar DEFAULT 'The payment window closed before we received confirmation.',
  	"tracking_cancelled_reason_failed" varchar DEFAULT 'The payment could not be completed.',
  	"tracking_step_delivered" varchar DEFAULT 'Delivered',
  	"tracking_status_cancelled" varchar DEFAULT 'Cancelled',
  	"tracking_status_refunded" varchar DEFAULT 'Refunded',
  	"tracking_items_title" varchar DEFAULT 'Items',
  	"tracking_quantity_label" varchar DEFAULT 'Qty',
  	"tracking_total_label" varchar DEFAULT 'Total',
  	"tracking_address_title" varchar DEFAULT 'Delivery address',
  	"tracking_courier_title" varchar DEFAULT 'Delivery partner',
  	"tracking_courier_name" varchar DEFAULT 'Courier',
  	"tracking_tracking_number" varchar DEFAULT 'Tracking number',
  	"tracking_tracking_link" varchar DEFAULT 'Track with the courier',
  	"tracking_no_courier_yet" varchar DEFAULT 'Tracking details will appear here once your order is on its way.',
  	"tracking_cancelled_notice" varchar DEFAULT 'This order was cancelled. If you have any questions, we are happy to help.',
  	"tracking_refunded_notice" varchar DEFAULT 'This order was refunded.',
  	"tracking_cancelled_contact_text" varchar DEFAULT 'Questions about this order?',
  	"tracking_help_text" varchar DEFAULT 'Need help with this order?',
  	"tracking_masked_note" varchar DEFAULT 'Some personal details are hidden on this page. Log in to see them in full.',
  	"tracking_create_account_title" varchar DEFAULT 'Keep all your orders in one place',
  	"tracking_create_account_text" varchar DEFAULT 'Create an account to see every order you place with us.',
  	"tracking_create_account_button" varchar DEFAULT 'Create an account',
  	"tracking_account_exists_text" varchar DEFAULT 'You have an account with us. Log in to see all your orders.',
  	"tracking_login_button" varchar DEFAULT 'Log in',
  	"login_title" varchar DEFAULT 'Log in',
  	"login_email_label" varchar DEFAULT 'Email',
  	"login_password_label" varchar DEFAULT 'Password',
  	"login_button" varchar DEFAULT 'Log in',
  	"login_busy" varchar DEFAULT 'Logging in',
  	"login_forgot_link" varchar DEFAULT 'Forgot your password?',
  	"login_register_prompt" varchar DEFAULT 'New here?',
  	"login_register_link" varchar DEFAULT 'Create an account',
  	"login_error" varchar DEFAULT 'Email or password is incorrect.',
  	"login_locked" varchar DEFAULT 'Too many attempts. Please try again in a few minutes.',
  	"register_title" varchar DEFAULT 'Create an account',
  	"register_name_label" varchar DEFAULT 'Name',
  	"register_email_label" varchar DEFAULT 'Email',
  	"register_phone_label" varchar DEFAULT 'Phone (optional)',
  	"register_password_label" varchar DEFAULT 'Password',
  	"register_password_hint" varchar DEFAULT 'At least 8 characters',
  	"register_button" varchar DEFAULT 'Create account',
  	"register_busy" varchar DEFAULT 'Creating account',
  	"register_login_prompt" varchar DEFAULT 'Already have an account?',
  	"register_login_link" varchar DEFAULT 'Log in',
  	"register_from_order_intro" varchar DEFAULT 'Your details from order {orderNumber} are filled in. Just choose a password.',
  	"register_exists" varchar DEFAULT 'An account with this email already exists. Please log in instead.',
  	"register_weak_password" varchar DEFAULT 'Choose a password with at least 8 characters.',
  	"register_invalid" varchar DEFAULT 'Please check your details and try again.',
  	"forgot_title" varchar DEFAULT 'Forgot your password?',
  	"forgot_intro" varchar DEFAULT 'Enter your email and we will send you a link to choose a new one.',
  	"forgot_email_label" varchar DEFAULT 'Email',
  	"forgot_button" varchar DEFAULT 'Send reset link',
  	"forgot_busy" varchar DEFAULT 'Sending',
  	"forgot_sent" varchar DEFAULT 'If an account exists for that email, a reset link is on its way.',
  	"forgot_back_to_login" varchar DEFAULT 'Back to log in',
  	"reset_title" varchar DEFAULT 'Choose a new password',
  	"reset_password_label" varchar DEFAULT 'New password',
  	"reset_password_hint" varchar DEFAULT 'At least 8 characters',
  	"reset_button" varchar DEFAULT 'Save password',
  	"reset_busy" varchar DEFAULT 'Saving',
  	"reset_invalid_link" varchar DEFAULT 'This reset link has expired or was already used. Please request a new one.',
  	"reset_weak_password" varchar DEFAULT 'Choose a password with at least 8 characters.',
  	"reset_request_new" varchar DEFAULT 'Request a new link',
  	"setup_title" varchar DEFAULT 'Choose your password',
  	"setup_intro" varchar DEFAULT 'Your account is almost ready. Choose a password to finish setting it up. You will then log in with your email address and this password.',
  	"setup_password_label" varchar DEFAULT 'New password',
  	"setup_confirm_label" varchar DEFAULT 'Confirm password',
  	"setup_password_hint" varchar DEFAULT 'At least 12 characters, with an uppercase letter, a lowercase letter, a number and a symbol.',
  	"setup_button" varchar DEFAULT 'Save password',
  	"setup_busy" varchar DEFAULT 'Saving',
  	"setup_mismatch" varchar DEFAULT 'The two passwords do not match.',
  	"setup_invalid_link" varchar DEFAULT 'This link has expired, was already used, or is not valid. If you already chose a password, log in instead.',
  	"setup_error" varchar DEFAULT 'We could not finish setting up your account just now. Please try again in a moment.',
  	"setup_login_link" varchar DEFAULT 'Go to log in',
  	"verify_success_title" varchar DEFAULT 'Email confirmed',
  	"verify_success_text" varchar DEFAULT 'Thank you. Your email address is confirmed and your earlier orders are now in your account.',
  	"verify_fail_title" varchar DEFAULT 'Link not valid',
  	"verify_fail_text" varchar DEFAULT 'This link has expired or is not valid. Log in and ask for a new one from your account page.',
  	"verify_continue" varchar DEFAULT 'Go to your account',
  	"account_title" varchar DEFAULT 'Your account',
  	"account_orders_title" varchar DEFAULT 'Your orders',
  	"account_no_orders" varchar DEFAULT 'You have no orders yet.',
  	"account_view_order" varchar DEFAULT 'View order',
  	"account_logout" varchar DEFAULT 'Log out',
  	"account_unverified_notice" varchar DEFAULT 'Please confirm your email address using the link we sent you.',
  	"account_resend_verification" varchar DEFAULT 'Send the link again',
  	"account_resend_done" varchar DEFAULT 'We have sent you a new link.',
  	"account_email_problem" varchar DEFAULT 'We could not send an email just now. Please try again later or contact us.',
  	"confirm_title" varchar DEFAULT 'Thank you.',
  	"confirm_body" varchar DEFAULT 'Your order is placed and your payment went through. There is nothing more you need to do.',
  	"confirm_order_number_label" varchar DEFAULT 'Order number',
  	"confirm_link_intro" varchar DEFAULT 'Follow your order any time with this private link:',
  	"confirm_copy" varchar DEFAULT 'Copy link',
  	"confirm_copied" varchar DEFAULT 'Copied',
  	"confirm_share" varchar DEFAULT 'Share on WhatsApp',
  	"confirm_processing" varchar DEFAULT 'We are finalising your order. This page updates by itself.',
  	"confirm_account_title" varchar DEFAULT 'Keep your orders in one place',
  	"confirm_account_text" varchar DEFAULT 'Create an account to see every order in one place.',
  	"confirm_account_button" varchar DEFAULT 'Create an account',
  	"confirm_view_order" varchar DEFAULT 'View your order',
  	"confirm_setup_done" varchar DEFAULT 'Your password is saved. Log in with your email address and this password to see your order.',
  	"confirm_setup_email_sent" varchar DEFAULT 'We sent a link to {email} so you can choose your password. It works for 24 hours.',
  	"confirm_setup_fallback" varchar DEFAULT 'Did not get the email? Check your spam folder, or contact us with your order number and we will help.',
  	"confirm_continue" varchar DEFAULT 'Keep browsing',
  	"reminder_title" varchar DEFAULT 'Your order is waiting',
  	"reminder_body" varchar DEFAULT 'You started an order and have not finished paying yet. Continue where you left off to keep your items.',
  	"reminder_order_label" varchar DEFAULT 'Order',
  	"reminder_time_label" varchar DEFAULT 'Time left',
  	"reminder_button" varchar DEFAULT 'Continue to payment',
  	"reminder_cancelled_line" varchar DEFAULT 'You went back before paying. Your items are still held for you for a little while.',
  	"reminder_ended_line" varchar DEFAULT 'That payment page has closed, so the items went back on the shelf. Your bag is still here if you would like to try again.',
  	"reminder_retry_line" varchar DEFAULT 'We could not reopen the payment page just now. Please try again in a moment.',
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "payment_settings_method_order" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"method" "enum_payment_settings_method_order_method" NOT NULL
  );
  
  CREATE TABLE "payment_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"payments_enabled" boolean DEFAULT true,
  	"active_online_provider" "enum_payment_settings_active_online_provider" DEFAULT 'stripe',
  	"legacy_env_checkout" boolean DEFAULT true,
  	"unavailable_heading" varchar DEFAULT 'Checkout temporarily unavailable',
  	"unavailable_message" varchar DEFAULT 'We are currently unable to accept payments. Please try again later.',
  	"show_contact_button" boolean DEFAULT true,
  	"contact_button_label" varchar DEFAULT 'Contact Us',
  	"contact_button_url" varchar,
  	"upi_page_heading" varchar DEFAULT 'Pay with UPI',
  	"upi_page_scan_help" varchar DEFAULT 'Scan this QR code with any UPI app. The amount and order number are already filled in.',
  	"upi_page_open_app_label" varchar DEFAULT 'Open my UPI app',
  	"upi_page_reference_label" varchar DEFAULT 'UPI transaction ID (UTR)',
  	"upi_page_reference_help" varchar DEFAULT 'After paying, open the payment details in your UPI app and enter the 12-digit UPI transaction ID (also called UTR or reference number). In Google Pay use the "UPI transaction ID", not the "Google transaction ID".',
  	"upi_page_submit_label" varchar DEFAULT 'I have paid',
  	"upi_page_received_heading" varchar DEFAULT 'Payment reference received',
  	"upi_page_received_body" varchar DEFAULT 'We will confirm your order once we see the payment in our bank account. This can take some time.',
  	"upi_page_expired_note" varchar DEFAULT 'This payment window has ended. If you already paid, contact us with your order number.',
  	"checkout_text_legend" varchar DEFAULT 'Payment method',
  	"checkout_text_coming_soon" varchar DEFAULT 'Coming soon',
  	"checkout_text_preview_note" varchar DEFAULT 'Preview only. This method cannot take payment yet.',
  	"checkout_text_loading" varchar DEFAULT 'Checking payment options',
  	"checkout_text_load_failed" varchar DEFAULT 'We could not check payment options. Please try again.',
  	"checkout_text_method_changed" varchar DEFAULT 'The payment method you chose is no longer available. Please choose another.',
  	"configure_method" "enum_payment_settings_configure_method" DEFAULT 'stripe',
  	"stripe_enabled" boolean DEFAULT true,
  	"stripe_display_enabled" boolean DEFAULT true,
  	"stripe_label" varchar DEFAULT 'Card, UPI and net banking',
  	"stripe_description" varchar DEFAULT 'Pay securely on Stripe.',
  	"stripe_mode" "enum_payment_settings_stripe_mode" DEFAULT 'test',
  	"stripe_live_confirm" varchar,
  	"stripe_test_secret_key" varchar,
  	"stripe_test_secret_key_set" boolean DEFAULT false,
  	"stripe_test_webhook_secret" varchar,
  	"stripe_test_webhook_secret_set" boolean DEFAULT false,
  	"stripe_test_revision_id" numeric,
  	"stripe_test_clear" boolean DEFAULT false,
  	"stripe_test_clear_confirm" varchar,
  	"stripe_live_secret_key" varchar,
  	"stripe_live_secret_key_set" boolean DEFAULT false,
  	"stripe_live_webhook_secret" varchar,
  	"stripe_live_webhook_secret_set" boolean DEFAULT false,
  	"stripe_live_revision_id" numeric,
  	"stripe_live_clear" boolean DEFAULT false,
  	"stripe_live_clear_confirm" varchar,
  	"razorpay_enabled" boolean DEFAULT false,
  	"razorpay_display_enabled" boolean DEFAULT false,
  	"razorpay_label" varchar DEFAULT 'Razorpay',
  	"razorpay_description" varchar DEFAULT 'Cards, UPI and net banking through Razorpay.',
  	"razorpay_mode" "enum_payment_settings_razorpay_mode" DEFAULT 'test',
  	"razorpay_test_public_key" varchar,
  	"razorpay_test_public_key_set" boolean DEFAULT false,
  	"razorpay_test_secret_key" varchar,
  	"razorpay_test_secret_key_set" boolean DEFAULT false,
  	"razorpay_test_webhook_secret" varchar,
  	"razorpay_test_webhook_secret_set" boolean DEFAULT false,
  	"razorpay_test_revision_id" numeric,
  	"razorpay_test_clear" boolean DEFAULT false,
  	"razorpay_test_clear_confirm" varchar,
  	"razorpay_live_public_key" varchar,
  	"razorpay_live_public_key_set" boolean DEFAULT false,
  	"razorpay_live_secret_key" varchar,
  	"razorpay_live_secret_key_set" boolean DEFAULT false,
  	"razorpay_live_webhook_secret" varchar,
  	"razorpay_live_webhook_secret_set" boolean DEFAULT false,
  	"razorpay_live_revision_id" numeric,
  	"razorpay_live_clear" boolean DEFAULT false,
  	"razorpay_live_clear_confirm" varchar,
  	"upi_enabled" boolean DEFAULT false,
  	"upi_display_enabled" boolean DEFAULT false,
  	"upi_label" varchar DEFAULT 'Pay by UPI QR',
  	"upi_description" varchar DEFAULT 'Scan a QR code with any UPI app.',
  	"upi_payee_name" varchar,
  	"upi_upi_id" varchar,
  	"upi_qr_image_id" integer,
  	"upi_instructions" varchar,
  	"upi_proof_mode" "enum_payment_settings_upi_proof_mode" DEFAULT 'optional',
  	"upi_pay_hold_minutes" numeric DEFAULT 30,
  	"upi_verify_hold_hours" numeric DEFAULT 24,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "users_role_history" ADD CONSTRAINT "users_role_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users_sessions" ADD CONSTRAINT "users_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "users" ADD CONSTRAINT "users_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "users" ADD CONSTRAINT "users_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "products_variants" ADD CONSTRAINT "products_variants_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "products_details" ADD CONSTRAINT "products_details_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "products_rels" ADD CONSTRAINT "products_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "products_rels" ADD CONSTRAINT "products_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "orders_items" ADD CONSTRAINT "orders_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "orders_items" ADD CONSTRAINT "orders_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "orders_status_history" ADD CONSTRAINT "orders_status_history_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "orders" ADD CONSTRAINT "orders_upi_proof_id_payment_proofs_id_fk" FOREIGN KEY ("upi_proof_id") REFERENCES "public"."payment_proofs"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "orders" ADD CONSTRAINT "orders_confirmed_by_id_users_id_fk" FOREIGN KEY ("confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "orders" ADD CONSTRAINT "orders_started_by_customer_id_customers_id_fk" FOREIGN KEY ("started_by_customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "customers_sessions" ADD CONSTRAINT "customers_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "account_setup_tokens" ADD CONSTRAINT "account_setup_tokens_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "account_setup_tokens" ADD CONSTRAINT "account_setup_tokens_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "staff_tokens" ADD CONSTRAINT "staff_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_products_fk" FOREIGN KEY ("products_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_orders_fk" FOREIGN KEY ("orders_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_subscribers_fk" FOREIGN KEY ("subscribers_id") REFERENCES "public"."subscribers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_customers_fk" FOREIGN KEY ("customers_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_email_log_fk" FOREIGN KEY ("email_log_id") REFERENCES "public"."email_log"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_email_outbox_fk" FOREIGN KEY ("email_outbox_id") REFERENCES "public"."email_outbox"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_notifications_fk" FOREIGN KEY ("staff_notifications_id") REFERENCES "public"."staff_notifications"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_notification_reads_fk" FOREIGN KEY ("staff_notification_reads_id") REFERENCES "public"."staff_notification_reads"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_account_setup_tokens_fk" FOREIGN KEY ("account_setup_tokens_id") REFERENCES "public"."account_setup_tokens"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_payment_credentials_fk" FOREIGN KEY ("payment_credentials_id") REFERENCES "public"."payment_credentials"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_payment_audit_fk" FOREIGN KEY ("payment_audit_id") REFERENCES "public"."payment_audit"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_payment_proofs_fk" FOREIGN KEY ("payment_proofs_id") REFERENCES "public"."payment_proofs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_tokens_fk" FOREIGN KEY ("staff_tokens_id") REFERENCES "public"."staff_tokens"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_staff_sessions_fk" FOREIGN KEY ("staff_sessions_id") REFERENCES "public"."staff_sessions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_auth_throttle_fk" FOREIGN KEY ("auth_throttle_id") REFERENCES "public"."auth_throttle"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_audit_log_fk" FOREIGN KEY ("audit_log_id") REFERENCES "public"."audit_log"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_role_config_versions_fk" FOREIGN KEY ("role_config_versions_id") REFERENCES "public"."role_config_versions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_role_config_drafts_fk" FOREIGN KEY ("role_config_drafts_id") REFERENCES "public"."role_config_drafts"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_customers_fk" FOREIGN KEY ("customers_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_header_nav_links" ADD CONSTRAINT "site_settings_header_nav_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings_footer_links" ADD CONSTRAINT "site_settings_footer_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."site_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "site_settings" ADD CONSTRAINT "site_settings_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "home_page" ADD CONSTRAINT "home_page_hero_image_id_media_id_fk" FOREIGN KEY ("hero_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "home_page_rels" ADD CONSTRAINT "home_page_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."home_page"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "home_page_rels" ADD CONSTRAINT "home_page_rels_products_fk" FOREIGN KEY ("products_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payment_settings_method_order" ADD CONSTRAINT "payment_settings_method_order_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."payment_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payment_settings" ADD CONSTRAINT "payment_settings_upi_qr_image_id_media_id_fk" FOREIGN KEY ("upi_qr_image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "users_role_history_order_idx" ON "users_role_history" USING btree ("_order");
  CREATE INDEX "users_role_history_parent_id_idx" ON "users_role_history" USING btree ("_parent_id");
  CREATE INDEX "users_sessions_order_idx" ON "users_sessions" USING btree ("_order");
  CREATE INDEX "users_sessions_parent_id_idx" ON "users_sessions" USING btree ("_parent_id");
  CREATE INDEX "users_photo_idx" ON "users" USING btree ("photo_id");
  CREATE INDEX "users_created_by_idx" ON "users" USING btree ("created_by_id");
  CREATE INDEX "users_updated_at_idx" ON "users" USING btree ("updated_at");
  CREATE INDEX "users_created_at_idx" ON "users" USING btree ("created_at");
  CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");
  CREATE INDEX "media_updated_at_idx" ON "media" USING btree ("updated_at");
  CREATE INDEX "media_created_at_idx" ON "media" USING btree ("created_at");
  CREATE UNIQUE INDEX "media_filename_idx" ON "media" USING btree ("filename");
  CREATE INDEX "media_sizes_thumb_sizes_thumb_filename_idx" ON "media" USING btree ("sizes_thumb_filename");
  CREATE INDEX "media_sizes_card_sizes_card_filename_idx" ON "media" USING btree ("sizes_card_filename");
  CREATE INDEX "products_variants_order_idx" ON "products_variants" USING btree ("_order");
  CREATE INDEX "products_variants_parent_id_idx" ON "products_variants" USING btree ("_parent_id");
  CREATE INDEX "products_details_order_idx" ON "products_details" USING btree ("_order");
  CREATE INDEX "products_details_parent_id_idx" ON "products_details" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "products_slug_idx" ON "products" USING btree ("slug");
  CREATE INDEX "products_updated_at_idx" ON "products" USING btree ("updated_at");
  CREATE INDEX "products_created_at_idx" ON "products" USING btree ("created_at");
  CREATE INDEX "products_rels_order_idx" ON "products_rels" USING btree ("order");
  CREATE INDEX "products_rels_parent_idx" ON "products_rels" USING btree ("parent_id");
  CREATE INDEX "products_rels_path_idx" ON "products_rels" USING btree ("path");
  CREATE INDEX "products_rels_media_id_idx" ON "products_rels" USING btree ("media_id");
  CREATE INDEX "orders_items_order_idx" ON "orders_items" USING btree ("_order");
  CREATE INDEX "orders_items_parent_id_idx" ON "orders_items" USING btree ("_parent_id");
  CREATE INDEX "orders_items_product_idx" ON "orders_items" USING btree ("product_id");
  CREATE INDEX "orders_status_history_order_idx" ON "orders_status_history" USING btree ("_order");
  CREATE INDEX "orders_status_history_parent_id_idx" ON "orders_status_history" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "orders_order_number_idx" ON "orders" USING btree ("order_number");
  CREATE INDEX "orders_upi_reference_idx" ON "orders" USING btree ("upi_reference");
  CREATE INDEX "orders_upi_proof_idx" ON "orders" USING btree ("upi_proof_id");
  CREATE UNIQUE INDEX "orders_stripe_session_id_idx" ON "orders" USING btree ("stripe_session_id");
  CREATE INDEX "orders_confirmed_by_idx" ON "orders" USING btree ("confirmed_by_id");
  CREATE INDEX "orders_started_by_customer_idx" ON "orders" USING btree ("started_by_customer_id");
  CREATE INDEX "orders_customer_idx" ON "orders" USING btree ("customer_id");
  CREATE INDEX "orders_updated_at_idx" ON "orders" USING btree ("updated_at");
  CREATE INDEX "orders_created_at_idx" ON "orders" USING btree ("created_at");
  CREATE UNIQUE INDEX "subscribers_email_idx" ON "subscribers" USING btree ("email");
  CREATE INDEX "subscribers_updated_at_idx" ON "subscribers" USING btree ("updated_at");
  CREATE INDEX "subscribers_created_at_idx" ON "subscribers" USING btree ("created_at");
  CREATE INDEX "customers_sessions_order_idx" ON "customers_sessions" USING btree ("_order");
  CREATE INDEX "customers_sessions_parent_id_idx" ON "customers_sessions" USING btree ("_parent_id");
  CREATE INDEX "customers_updated_at_idx" ON "customers" USING btree ("updated_at");
  CREATE INDEX "customers_created_at_idx" ON "customers" USING btree ("created_at");
  CREATE UNIQUE INDEX "customers_email_idx" ON "customers" USING btree ("email");
  CREATE INDEX "email_log_updated_at_idx" ON "email_log" USING btree ("updated_at");
  CREATE INDEX "email_log_created_at_idx" ON "email_log" USING btree ("created_at");
  CREATE UNIQUE INDEX "email_outbox_idempotency_key_idx" ON "email_outbox" USING btree ("idempotency_key");
  CREATE INDEX "email_outbox_kind_idx" ON "email_outbox" USING btree ("kind");
  CREATE INDEX "email_outbox_state_idx" ON "email_outbox" USING btree ("state");
  CREATE INDEX "email_outbox_next_attempt_at_idx" ON "email_outbox" USING btree ("next_attempt_at");
  CREATE INDEX "email_outbox_locked_until_idx" ON "email_outbox" USING btree ("locked_until");
  CREATE INDEX "email_outbox_updated_at_idx" ON "email_outbox" USING btree ("updated_at");
  CREATE INDEX "email_outbox_created_at_idx" ON "email_outbox" USING btree ("created_at");
  CREATE INDEX "staff_notifications_type_idx" ON "staff_notifications" USING btree ("type");
  CREATE UNIQUE INDEX "staff_notifications_dedupe_key_idx" ON "staff_notifications" USING btree ("dedupe_key");
  CREATE INDEX "staff_notifications_group_key_idx" ON "staff_notifications" USING btree ("group_key");
  CREATE INDEX "staff_notifications_last_event_at_idx" ON "staff_notifications" USING btree ("last_event_at");
  CREATE INDEX "staff_notifications_updated_at_idx" ON "staff_notifications" USING btree ("updated_at");
  CREATE INDEX "staff_notifications_created_at_idx" ON "staff_notifications" USING btree ("created_at");
  CREATE UNIQUE INDEX "staff_notification_reads_key_idx" ON "staff_notification_reads" USING btree ("key");
  CREATE INDEX "staff_notification_reads_user_id_idx" ON "staff_notification_reads" USING btree ("user_id");
  CREATE INDEX "staff_notification_reads_notification_id_idx" ON "staff_notification_reads" USING btree ("notification_id");
  CREATE INDEX "staff_notification_reads_read_at_idx" ON "staff_notification_reads" USING btree ("read_at");
  CREATE INDEX "staff_notification_reads_updated_at_idx" ON "staff_notification_reads" USING btree ("updated_at");
  CREATE INDEX "staff_notification_reads_created_at_idx" ON "staff_notification_reads" USING btree ("created_at");
  CREATE UNIQUE INDEX "account_setup_tokens_token_hash_idx" ON "account_setup_tokens" USING btree ("token_hash");
  CREATE INDEX "account_setup_tokens_customer_idx" ON "account_setup_tokens" USING btree ("customer_id");
  CREATE INDEX "account_setup_tokens_order_idx" ON "account_setup_tokens" USING btree ("order_id");
  CREATE INDEX "account_setup_tokens_updated_at_idx" ON "account_setup_tokens" USING btree ("updated_at");
  CREATE INDEX "account_setup_tokens_created_at_idx" ON "account_setup_tokens" USING btree ("created_at");
  CREATE INDEX "payment_credentials_provider_idx" ON "payment_credentials" USING btree ("provider");
  CREATE INDEX "payment_credentials_mode_idx" ON "payment_credentials" USING btree ("mode");
  CREATE INDEX "payment_credentials_status_idx" ON "payment_credentials" USING btree ("status");
  CREATE INDEX "payment_credentials_updated_at_idx" ON "payment_credentials" USING btree ("updated_at");
  CREATE INDEX "payment_credentials_created_at_idx" ON "payment_credentials" USING btree ("created_at");
  CREATE INDEX "payment_audit_action_idx" ON "payment_audit" USING btree ("action");
  CREATE INDEX "payment_audit_updated_at_idx" ON "payment_audit" USING btree ("updated_at");
  CREATE INDEX "payment_audit_created_at_idx" ON "payment_audit" USING btree ("created_at");
  CREATE INDEX "payment_proofs_order_number_idx" ON "payment_proofs" USING btree ("order_number");
  CREATE INDEX "payment_proofs_updated_at_idx" ON "payment_proofs" USING btree ("updated_at");
  CREATE INDEX "payment_proofs_created_at_idx" ON "payment_proofs" USING btree ("created_at");
  CREATE UNIQUE INDEX "payment_proofs_filename_idx" ON "payment_proofs" USING btree ("filename");
  CREATE UNIQUE INDEX "staff_tokens_token_hash_idx" ON "staff_tokens" USING btree ("token_hash");
  CREATE INDEX "staff_tokens_user_idx" ON "staff_tokens" USING btree ("user_id");
  CREATE INDEX "staff_tokens_updated_at_idx" ON "staff_tokens" USING btree ("updated_at");
  CREATE INDEX "staff_tokens_created_at_idx" ON "staff_tokens" USING btree ("created_at");
  CREATE UNIQUE INDEX "staff_sessions_sid_idx" ON "staff_sessions" USING btree ("sid");
  CREATE INDEX "staff_sessions_user_idx" ON "staff_sessions" USING btree ("user_id");
  CREATE INDEX "staff_sessions_updated_at_idx" ON "staff_sessions" USING btree ("updated_at");
  CREATE INDEX "staff_sessions_created_at_idx" ON "staff_sessions" USING btree ("created_at");
  CREATE UNIQUE INDEX "auth_throttle_key_idx" ON "auth_throttle" USING btree ("key");
  CREATE INDEX "auth_throttle_updated_at_idx" ON "auth_throttle" USING btree ("updated_at");
  CREATE INDEX "auth_throttle_created_at_idx" ON "auth_throttle" USING btree ("created_at");
  CREATE UNIQUE INDEX "audit_log_event_id_idx" ON "audit_log" USING btree ("event_id");
  CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at");
  CREATE INDEX "audit_log_correlation_id_idx" ON "audit_log" USING btree ("correlation_id");
  CREATE INDEX "audit_log_category_idx" ON "audit_log" USING btree ("category");
  CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");
  CREATE INDEX "audit_log_outcome_idx" ON "audit_log" USING btree ("outcome");
  CREATE INDEX "audit_log_severity_idx" ON "audit_log" USING btree ("severity");
  CREATE INDEX "audit_log_actor_id_idx" ON "audit_log" USING btree ("actor_id");
  CREATE INDEX "audit_log_resource_type_idx" ON "audit_log" USING btree ("resource_type");
  CREATE INDEX "audit_log_resource_id_idx" ON "audit_log" USING btree ("resource_id");
  CREATE INDEX "audit_log_updated_at_idx" ON "audit_log" USING btree ("updated_at");
  CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");
  CREATE UNIQUE INDEX "role_config_versions_key_idx" ON "role_config_versions" USING btree ("key");
  CREATE INDEX "role_config_versions_role_idx" ON "role_config_versions" USING btree ("role");
  CREATE INDEX "role_config_versions_updated_at_idx" ON "role_config_versions" USING btree ("updated_at");
  CREATE INDEX "role_config_versions_created_at_idx" ON "role_config_versions" USING btree ("created_at");
  CREATE UNIQUE INDEX "role_config_drafts_key_idx" ON "role_config_drafts" USING btree ("key");
  CREATE INDEX "role_config_drafts_role_idx" ON "role_config_drafts" USING btree ("role");
  CREATE INDEX "role_config_drafts_updated_at_idx" ON "role_config_drafts" USING btree ("updated_at");
  CREATE INDEX "role_config_drafts_created_at_idx" ON "role_config_drafts" USING btree ("created_at");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "payload_kv" USING btree ("key");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_users_id_idx" ON "payload_locked_documents_rels" USING btree ("users_id");
  CREATE INDEX "payload_locked_documents_rels_media_id_idx" ON "payload_locked_documents_rels" USING btree ("media_id");
  CREATE INDEX "payload_locked_documents_rels_products_id_idx" ON "payload_locked_documents_rels" USING btree ("products_id");
  CREATE INDEX "payload_locked_documents_rels_orders_id_idx" ON "payload_locked_documents_rels" USING btree ("orders_id");
  CREATE INDEX "payload_locked_documents_rels_subscribers_id_idx" ON "payload_locked_documents_rels" USING btree ("subscribers_id");
  CREATE INDEX "payload_locked_documents_rels_customers_id_idx" ON "payload_locked_documents_rels" USING btree ("customers_id");
  CREATE INDEX "payload_locked_documents_rels_email_log_id_idx" ON "payload_locked_documents_rels" USING btree ("email_log_id");
  CREATE INDEX "payload_locked_documents_rels_email_outbox_id_idx" ON "payload_locked_documents_rels" USING btree ("email_outbox_id");
  CREATE INDEX "payload_locked_documents_rels_staff_notifications_id_idx" ON "payload_locked_documents_rels" USING btree ("staff_notifications_id");
  CREATE INDEX "payload_locked_documents_rels_staff_notification_reads_i_idx" ON "payload_locked_documents_rels" USING btree ("staff_notification_reads_id");
  CREATE INDEX "payload_locked_documents_rels_account_setup_tokens_id_idx" ON "payload_locked_documents_rels" USING btree ("account_setup_tokens_id");
  CREATE INDEX "payload_locked_documents_rels_payment_credentials_id_idx" ON "payload_locked_documents_rels" USING btree ("payment_credentials_id");
  CREATE INDEX "payload_locked_documents_rels_payment_audit_id_idx" ON "payload_locked_documents_rels" USING btree ("payment_audit_id");
  CREATE INDEX "payload_locked_documents_rels_payment_proofs_id_idx" ON "payload_locked_documents_rels" USING btree ("payment_proofs_id");
  CREATE INDEX "payload_locked_documents_rels_staff_tokens_id_idx" ON "payload_locked_documents_rels" USING btree ("staff_tokens_id");
  CREATE INDEX "payload_locked_documents_rels_staff_sessions_id_idx" ON "payload_locked_documents_rels" USING btree ("staff_sessions_id");
  CREATE INDEX "payload_locked_documents_rels_auth_throttle_id_idx" ON "payload_locked_documents_rels" USING btree ("auth_throttle_id");
  CREATE INDEX "payload_locked_documents_rels_audit_log_id_idx" ON "payload_locked_documents_rels" USING btree ("audit_log_id");
  CREATE INDEX "payload_locked_documents_rels_role_config_versions_id_idx" ON "payload_locked_documents_rels" USING btree ("role_config_versions_id");
  CREATE INDEX "payload_locked_documents_rels_role_config_drafts_id_idx" ON "payload_locked_documents_rels" USING btree ("role_config_drafts_id");
  CREATE INDEX "payload_preferences_key_idx" ON "payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_users_id_idx" ON "payload_preferences_rels" USING btree ("users_id");
  CREATE INDEX "payload_preferences_rels_customers_id_idx" ON "payload_preferences_rels" USING btree ("customers_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "payload_migrations" USING btree ("created_at");
  CREATE INDEX "site_settings_header_nav_links_order_idx" ON "site_settings_header_nav_links" USING btree ("_order");
  CREATE INDEX "site_settings_header_nav_links_parent_id_idx" ON "site_settings_header_nav_links" USING btree ("_parent_id");
  CREATE INDEX "site_settings_footer_links_order_idx" ON "site_settings_footer_links" USING btree ("_order");
  CREATE INDEX "site_settings_footer_links_parent_id_idx" ON "site_settings_footer_links" USING btree ("_parent_id");
  CREATE INDEX "site_settings_logo_idx" ON "site_settings" USING btree ("logo_id");
  CREATE INDEX "home_page_hero_hero_image_idx" ON "home_page" USING btree ("hero_image_id");
  CREATE INDEX "home_page_rels_order_idx" ON "home_page_rels" USING btree ("order");
  CREATE INDEX "home_page_rels_parent_idx" ON "home_page_rels" USING btree ("parent_id");
  CREATE INDEX "home_page_rels_path_idx" ON "home_page_rels" USING btree ("path");
  CREATE INDEX "home_page_rels_products_id_idx" ON "home_page_rels" USING btree ("products_id");
  CREATE INDEX "payment_settings_method_order_order_idx" ON "payment_settings_method_order" USING btree ("_order");
  CREATE INDEX "payment_settings_method_order_parent_id_idx" ON "payment_settings_method_order" USING btree ("_parent_id");
  CREATE INDEX "payment_settings_upi_upi_qr_image_idx" ON "payment_settings" USING btree ("upi_qr_image_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "users_role_history" CASCADE;
  DROP TABLE "users_sessions" CASCADE;
  DROP TABLE "users" CASCADE;
  DROP TABLE "media" CASCADE;
  DROP TABLE "products_variants" CASCADE;
  DROP TABLE "products_details" CASCADE;
  DROP TABLE "products" CASCADE;
  DROP TABLE "products_rels" CASCADE;
  DROP TABLE "orders_items" CASCADE;
  DROP TABLE "orders_status_history" CASCADE;
  DROP TABLE "orders" CASCADE;
  DROP TABLE "subscribers" CASCADE;
  DROP TABLE "customers_sessions" CASCADE;
  DROP TABLE "customers" CASCADE;
  DROP TABLE "email_log" CASCADE;
  DROP TABLE "email_outbox" CASCADE;
  DROP TABLE "staff_notifications" CASCADE;
  DROP TABLE "staff_notification_reads" CASCADE;
  DROP TABLE "account_setup_tokens" CASCADE;
  DROP TABLE "payment_credentials" CASCADE;
  DROP TABLE "payment_audit" CASCADE;
  DROP TABLE "payment_proofs" CASCADE;
  DROP TABLE "staff_tokens" CASCADE;
  DROP TABLE "staff_sessions" CASCADE;
  DROP TABLE "auth_throttle" CASCADE;
  DROP TABLE "audit_log" CASCADE;
  DROP TABLE "role_config_versions" CASCADE;
  DROP TABLE "role_config_drafts" CASCADE;
  DROP TABLE "payload_kv" CASCADE;
  DROP TABLE "payload_locked_documents" CASCADE;
  DROP TABLE "payload_locked_documents_rels" CASCADE;
  DROP TABLE "payload_preferences" CASCADE;
  DROP TABLE "payload_preferences_rels" CASCADE;
  DROP TABLE "payload_migrations" CASCADE;
  DROP TABLE "site_settings_header_nav_links" CASCADE;
  DROP TABLE "site_settings_footer_links" CASCADE;
  DROP TABLE "site_settings" CASCADE;
  DROP TABLE "home_page" CASCADE;
  DROP TABLE "home_page_rels" CASCADE;
  DROP TABLE "email_settings" CASCADE;
  DROP TABLE "account_settings" CASCADE;
  DROP TABLE "payment_settings_method_order" CASCADE;
  DROP TABLE "payment_settings" CASCADE;
  DROP TYPE "public"."enum_users_role";
  DROP TYPE "public"."enum_users_status";
  DROP TYPE "public"."enum_users_onboarding_state";
  DROP TYPE "public"."enum_products_status";
  DROP TYPE "public"."enum_orders_status";
  DROP TYPE "public"."enum_orders_payment_method";
  DROP TYPE "public"."enum_orders_payment_provider";
  DROP TYPE "public"."enum_orders_payment_mode";
  DROP TYPE "public"."enum_orders_confirmed_via";
  DROP TYPE "public"."enum_orders_customer_type";
  DROP TYPE "public"."enum_customers_account_origin";
  DROP TYPE "public"."enum_email_log_status";
  DROP TYPE "public"."enum_email_outbox_state";
  DROP TYPE "public"."enum_email_outbox_last_failure";
  DROP TYPE "public"."enum_staff_notifications_type";
  DROP TYPE "public"."enum_account_setup_tokens_purpose";
  DROP TYPE "public"."enum_payment_credentials_provider";
  DROP TYPE "public"."enum_payment_credentials_mode";
  DROP TYPE "public"."enum_payment_credentials_status";
  DROP TYPE "public"."enum_payment_credentials_source";
  DROP TYPE "public"."enum_staff_tokens_purpose";
  DROP TYPE "public"."enum_auth_throttle_kind";
  DROP TYPE "public"."enum_email_settings_provider";
  DROP TYPE "public"."enum_payment_settings_method_order_method";
  DROP TYPE "public"."enum_payment_settings_active_online_provider";
  DROP TYPE "public"."enum_payment_settings_configure_method";
  DROP TYPE "public"."enum_payment_settings_stripe_mode";
  DROP TYPE "public"."enum_payment_settings_razorpay_mode";
  DROP TYPE "public"."enum_payment_settings_upi_proof_mode";`)
}
