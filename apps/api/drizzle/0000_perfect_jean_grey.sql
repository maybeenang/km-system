CREATE TABLE "allocation_configs" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"period" text NOT NULL,
	"definition" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_by" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "allocation_snapshots" (
	"closing_id" integer PRIMARY KEY NOT NULL,
	"definition" text NOT NULL,
	"result" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"config_id" integer,
	"config_period" text,
	"config_revision" integer
);
--> statement-breakpoint
CREATE TABLE "attendances" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	"status" text DEFAULT 'CHECKED_IN' NOT NULL,
	"checked_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_out_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" integer,
	"payload" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automatic_closing_config" (
	"id" integer PRIMARY KEY NOT NULL,
	"start_period" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "automatic_closing_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"period" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"last_error" text,
	"last_attempt_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"showroom_name" text,
	"phone" text,
	"address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "closing_work_order_snapshots" (
	"work_order_id" integer PRIMARY KEY NOT NULL,
	"closing_id" integer NOT NULL,
	"client_id" integer,
	"client_name" text,
	"showroom_name" text,
	"plate_number" text,
	"vehicle_info" text,
	"description" text,
	"completed_at" timestamp with time zone,
	"amount" bigint NOT NULL,
	"payment_status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"created_by" integer NOT NULL,
	"request_key" text,
	"request_hash" text,
	"work_order_id" integer,
	"closing_id" integer,
	"type" text DEFAULT 'EXPENSE' NOT NULL,
	"title" text NOT NULL,
	"amount" bigint NOT NULL,
	"notes" text,
	"category" text,
	"transaction_date" text,
	"receipt_key" text,
	"closing_client_name" text,
	"closing_showroom_name" text,
	"closing_plate_number" text,
	"closing_vehicle_info" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "location_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"attendance_id" integer NOT NULL,
	"lat" text NOT NULL,
	"lng" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_closings" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"branch_name_snapshot" text,
	"detail_snapshot_version" integer DEFAULT 0 NOT NULL,
	"period" text NOT NULL,
	"total_jobs" integer DEFAULT 0 NOT NULL,
	"total_income" bigint DEFAULT 0 NOT NULL,
	"total_expense" bigint DEFAULT 0 NOT NULL,
	"net_profit" bigint DEFAULT 0 NOT NULL,
	"closed_by" integer NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_change_challenges" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"password_hash_at_issue" text,
	"expires_at" bigint NOT NULL,
	"sent_at" bigint NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_recovery_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" bigint NOT NULL,
	"attempts" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "permissions" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	CONSTRAINT "permissions_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"role_id" integer NOT NULL,
	"permission_id" integer NOT NULL,
	CONSTRAINT "role_permissions_role_id_permission_id_pk" PRIMARY KEY("role_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "setting_keys" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" text DEFAULT 'string' NOT NULL,
	"group" text DEFAULT 'general' NOT NULL,
	"default_value" text,
	"description" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	CONSTRAINT "setting_keys_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "setting_values" (
	"id" serial PRIMARY KEY NOT NULL,
	"setting_key_id" integer NOT NULL,
	"branch_id" integer,
	"value" text NOT NULL,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "storage_blobs" (
	"key" text PRIMARY KEY NOT NULL,
	"mime_type" text NOT NULL,
	"data" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_branches" (
	"user_id" integer NOT NULL,
	"branch_id" integer NOT NULL,
	CONSTRAINT "user_branches_user_id_branch_id_pk" PRIMARY KEY("user_id","branch_id")
);
--> statement-breakpoint
CREATE TABLE "user_permissions" (
	"user_id" integer NOT NULL,
	"permission_id" integer NOT NULL,
	CONSTRAINT "user_permissions_user_id_permission_id_pk" PRIMARY KEY("user_id","permission_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"username" text NOT NULL,
	"phone" text,
	"password_hash" text NOT NULL,
	"email" text,
	"token_version" integer DEFAULT 0 NOT NULL,
	"role_id" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "work_order_photos" (
	"id" serial PRIMARY KEY NOT NULL,
	"work_order_id" integer NOT NULL,
	"type" text NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" text DEFAULT 'image/jpeg' NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"uploaded_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"branch_id" integer NOT NULL,
	"client_id" integer,
	"created_by" integer NOT NULL,
	"request_key" text,
	"request_hash" text,
	"assigned_to" integer,
	"closing_id" integer,
	"plate_number" text,
	"vehicle_info" text,
	"description" text,
	"total_amount" bigint DEFAULT 0 NOT NULL,
	"payment_status" text DEFAULT 'NA' NOT NULL,
	"closing_payment_status" text,
	"work_status" text DEFAULT 'PENDING' NOT NULL,
	"reject_reason" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "allocation_configs" ADD CONSTRAINT "allocation_configs_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_configs" ADD CONSTRAINT "allocation_configs_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_snapshots" ADD CONSTRAINT "allocation_snapshots_closing_id_monthly_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."monthly_closings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automatic_closing_jobs" ADD CONSTRAINT "automatic_closing_jobs_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_work_order_snapshots" ADD CONSTRAINT "closing_work_order_snapshots_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "closing_work_order_snapshots" ADD CONSTRAINT "closing_work_order_snapshots_closing_id_monthly_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."monthly_closings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_closing_id_monthly_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."monthly_closings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_logs" ADD CONSTRAINT "location_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_logs" ADD CONSTRAINT "location_logs_attendance_id_attendances_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_closings" ADD CONSTRAINT "monthly_closings_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_closings" ADD CONSTRAINT "monthly_closings_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_change_challenges" ADD CONSTRAINT "password_change_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_values" ADD CONSTRAINT "setting_values_setting_key_id_setting_keys_id_fk" FOREIGN KEY ("setting_key_id") REFERENCES "public"."setting_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_values" ADD CONSTRAINT "setting_values_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_values" ADD CONSTRAINT "setting_values_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_id_permissions_id_fk" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_photos" ADD CONSTRAINT "work_order_photos_work_order_id_work_orders_id_fk" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_photos" ADD CONSTRAINT "work_order_photos_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_closing_id_monthly_closings_id_fk" FOREIGN KEY ("closing_id") REFERENCES "public"."monthly_closings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_configs_branch_period_idx" ON "allocation_configs" USING btree ("branch_id","period");--> statement-breakpoint
CREATE INDEX "attendances_user_status_id_idx" ON "attendances" USING btree ("user_id","status","id");--> statement-breakpoint
CREATE INDEX "attendances_branch_user_id_idx" ON "attendances" USING btree ("branch_id","user_id","id");--> statement-breakpoint
CREATE INDEX "auth_sessions_expires_at_idx" ON "auth_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "automatic_closing_jobs_branch_period_idx" ON "automatic_closing_jobs" USING btree ("branch_id","period");--> statement-breakpoint
CREATE INDEX "closing_wo_snapshots_closing_payment_idx" ON "closing_work_order_snapshots" USING btree ("closing_id","payment_status");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_creator_request_key_idx" ON "expenses" USING btree ("created_by","request_key");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_wo_income_unique_idx" ON "expenses" USING btree ("work_order_id") WHERE "expenses"."work_order_id" IS NOT NULL AND "expenses"."type" = 'INCOME';--> statement-breakpoint
CREATE INDEX "expenses_branch_date_idx" ON "expenses" USING btree ("branch_id","transaction_date","created_at");--> statement-breakpoint
CREATE INDEX "expenses_closing_branch_idx" ON "expenses" USING btree ("closing_id","branch_id");--> statement-breakpoint
CREATE INDEX "expenses_work_order_id_idx" ON "expenses" USING btree ("work_order_id");--> statement-breakpoint
CREATE INDEX "location_logs_attendance_id_idx" ON "location_logs" USING btree ("attendance_id","id");--> statement-breakpoint
CREATE INDEX "location_logs_user_recorded_idx" ON "location_logs" USING btree ("user_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "monthly_closings_branch_period_idx" ON "monthly_closings" USING btree ("branch_id","period");--> statement-breakpoint
CREATE UNIQUE INDEX "setting_values_key_branch_idx" ON "setting_values" USING btree ("setting_key_id","branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "setting_values_key_global_idx" ON "setting_values" USING btree ("setting_key_id") WHERE "setting_values"."branch_id" IS NULL;--> statement-breakpoint
CREATE INDEX "work_order_photos_wo_type_idx" ON "work_order_photos" USING btree ("work_order_id","type");--> statement-breakpoint
CREATE INDEX "work_order_photos_storage_key_idx" ON "work_order_photos" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "work_orders_creator_request_key_idx" ON "work_orders" USING btree ("created_by","request_key");--> statement-breakpoint
CREATE INDEX "work_orders_branch_status_payment_idx" ON "work_orders" USING btree ("branch_id","work_status","payment_status","total_amount");--> statement-breakpoint
CREATE INDEX "work_orders_branch_status_id_idx" ON "work_orders" USING btree ("branch_id","work_status","id");--> statement-breakpoint
CREATE INDEX "work_orders_branch_status_completed_idx" ON "work_orders" USING btree ("branch_id","work_status","completed_at");--> statement-breakpoint
CREATE INDEX "work_orders_branch_id_idx" ON "work_orders" USING btree ("branch_id","id");--> statement-breakpoint
CREATE INDEX "work_orders_assigned_status_completed_idx" ON "work_orders" USING btree ("assigned_to","work_status","completed_at");--> statement-breakpoint
CREATE INDEX "work_orders_client_id_idx" ON "work_orders" USING btree ("client_id","id");--> statement-breakpoint
CREATE INDEX "work_orders_closing_id_idx" ON "work_orders" USING btree ("closing_id");