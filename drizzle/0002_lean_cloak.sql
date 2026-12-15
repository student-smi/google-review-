CREATE TABLE `enquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`company` text NOT NULL,
	`contact_person` text NOT NULL,
	`mobile` text NOT NULL,
	`email` text NOT NULL,
	`locations` integer DEFAULT 1 NOT NULL,
	`quantity` text NOT NULL,
	`product` text NOT NULL,
	`message` text,
	`status` text DEFAULT 'new' NOT NULL,
	`notes` text,
	`source` text DEFAULT 'landing_page' NOT NULL,
	`assigned_to` text,
	`stage` text DEFAULT 'new',
	`follow_up_date` text,
	`follow_up_status` text DEFAULT 'pending',
	`deal_value` integer DEFAULT 0,
	`activity_log` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_enquiries_created` ON `enquiries` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_enquiries_status` ON `enquiries` (`status`);--> statement-breakpoint
CREATE INDEX `idx_enquiries_stage` ON `enquiries` (`stage`);--> statement-breakpoint
CREATE TABLE `gmb_posts` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`branch_id` text,
	`topic_type` text DEFAULT 'STANDARD' NOT NULL,
	`headline` text,
	`summary` text NOT NULL,
	`coupon_code` text,
	`call_to_action_type` text,
	`call_to_action_url` text,
	`media_url` text,
	`google_post_id` text,
	`search_url` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`error_message` text,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `businesses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_gmb_posts_business` ON `gmb_posts` (`business_id`);--> statement-breakpoint
CREATE INDEX `idx_gmb_posts_status` ON `gmb_posts` (`status`);--> statement-breakpoint
CREATE INDEX `idx_gmb_posts_created` ON `gmb_posts` (`created_at`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`invoice_number` text NOT NULL,
	`customer_id` text,
	`customer_name` text NOT NULL,
	`customer_email` text NOT NULL,
	`customer_phone` text,
	`business_id` text,
	`business_name` text,
	`items_json` text NOT NULL,
	`subtotal` integer NOT NULL,
	`tax_rate` integer DEFAULT 18,
	`tax_amount` integer NOT NULL,
	`total_amount` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`payment_method` text DEFAULT 'upi',
	`payment_id` text,
	`paid_at` integer,
	`due_date` integer,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invoices_invoice_number_unique` ON `invoices` (`invoice_number`);--> statement-breakpoint
CREATE INDEX `idx_invoices_customer` ON `invoices` (`customer_id`);--> statement-breakpoint
CREATE INDEX `idx_invoices_status` ON `invoices` (`status`);--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`badge` text,
	`price` integer NOT NULL,
	`billing_period` text DEFAULT 'monthly' NOT NULL,
	`max_locations` integer DEFAULT 1 NOT NULL,
	`features_json` text NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `businesses` ADD `cover_image_url` text;--> statement-breakpoint
ALTER TABLE `businesses` ADD `tagline` text;--> statement-breakpoint
ALTER TABLE `businesses` ADD `whatsapp` text;--> statement-breakpoint
ALTER TABLE `businesses` ADD `instagram_url` text;--> statement-breakpoint
ALTER TABLE `businesses` ADD `is_primary` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `locations` ADD `chips_json` text;--> statement-breakpoint
ALTER TABLE `users` ADD `plan_id` text;--> statement-breakpoint
ALTER TABLE `users` ADD `plan_name` text;--> statement-breakpoint
ALTER TABLE `users` ADD `plan_expires_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `plan_status` text DEFAULT 'active';--> statement-breakpoint
ALTER TABLE `users` ADD `last_upi_ref` text;--> statement-breakpoint
ALTER TABLE `users` ADD `billing_cycle` text DEFAULT 'monthly';--> statement-breakpoint
ALTER TABLE `users` ADD `phone` text;