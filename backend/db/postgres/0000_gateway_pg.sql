CREATE TABLE "api_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint,
	"last_used_at" bigint
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"actor_user_id" text,
	"source" text DEFAULT 'user' NOT NULL,
	"action" text NOT NULL,
	"integration_id" text,
	"target_id" text,
	"metadata" jsonb,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connection_states" (
	"id" text PRIMARY KEY NOT NULL,
	"connection_id" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint,
	"result" text,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "connection_tokens" (
	"connection_id" text PRIMARY KEY NOT NULL,
	"access_token_enc" text NOT NULL,
	"refresh_token_enc" text,
	"token_type" text DEFAULT 'Bearer' NOT NULL,
	"access_expires_at" bigint NOT NULL,
	"refreshed_at" bigint NOT NULL,
	"refresh_failures" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"key_version" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connections" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"client_id" text,
	"client_secret_enc" text,
	"provider_config" jsonb,
	"account_user_id" text,
	"account_name" text,
	"account_email" text,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"connected_at" bigint,
	"last_used_at" bigint
);
--> statement-breakpoint
CREATE TABLE "api_discovery" (
	"team_id" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"state" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gateway_access" (
	"gateway_id" text NOT NULL,
	"key_id" text NOT NULL,
	CONSTRAINT "gateway_access_gateway_id_key_id_pk" PRIMARY KEY("gateway_id","key_id")
);
--> statement-breakpoint
CREATE TABLE "gateway_endpoints" (
	"gateway_id" text NOT NULL,
	"endpoint_id" text NOT NULL,
	CONSTRAINT "gateway_endpoints_gateway_id_endpoint_id_pk" PRIMARY KEY("gateway_id","endpoint_id")
);
--> statement-breakpoint
CREATE TABLE "gateway_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"integration_id" text,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"key_enc" text,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint,
	"last_used_at" bigint,
	"revoked_at" bigint
);
--> statement-breakpoint
CREATE TABLE "gateway_receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"received" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gateways" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"slug" text NOT NULL,
	"slug_changed_at" bigint,
	"created_by" text,
	"name" text NOT NULL,
	"created_at" bigint NOT NULL,
	CONSTRAINT "gateways_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "identity_hints" (
	"endpoint_id" text NOT NULL,
	"revision" integer NOT NULL,
	"path" text NOT NULL,
	"count" integer NOT NULL,
	"seen" bigint NOT NULL,
	CONSTRAINT "identity_hints_endpoint_id_revision_path_pk" PRIMARY KEY("endpoint_id","revision","path")
);
--> statement-breakpoint
CREATE TABLE "identity_rules" (
	"endpoint_id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"revision" integer NOT NULL,
	"config" jsonb NOT NULL,
	"history" jsonb NOT NULL,
	"reviewed" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'Pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity_settings" (
	"team_id" text PRIMARY KEY NOT NULL,
	"days" integer DEFAULT 7 NOT NULL,
	"reviewed" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"provider" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"client_id" text,
	"client_secret_enc" text,
	"provider_config" jsonb,
	"account_user_id" text,
	"account_name" text,
	"account_email" text,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"connected_at" bigint,
	"last_used_at" bigint,
	"upstream_url" text,
	"connection_id" text,
	"route_method" text DEFAULT 'ANY' NOT NULL,
	"route_path" text,
	"timeout_seconds" integer DEFAULT 30 NOT NULL,
	"rate_limit_per_minute" integer DEFAULT 0 NOT NULL,
	"allowed_origins" jsonb DEFAULT '[]' NOT NULL,
	"log_requests" boolean DEFAULT true NOT NULL,
	"transform" jsonb DEFAULT '{"request":{"headers":[],"body":[]},"response":{"headers":[],"body":[]}}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_states" (
	"id" text PRIMARY KEY NOT NULL,
	"integration_id" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" bigint NOT NULL,
	"used_at" bigint,
	"result" text,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "oauth_tokens" (
	"integration_id" text PRIMARY KEY NOT NULL,
	"access_token_enc" text NOT NULL,
	"refresh_token_enc" text,
	"token_type" text DEFAULT 'Bearer' NOT NULL,
	"access_expires_at" bigint NOT NULL,
	"refreshed_at" bigint NOT NULL,
	"refresh_failures" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"key_version" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "path_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"name" text NOT NULL,
	"method" text NOT NULL,
	"kind" text NOT NULL,
	"pattern" text NOT NULL,
	"applies_from" bigint NOT NULL,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_fields" (
	"team_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"endpoint_id" text NOT NULL,
	"field" text NOT NULL,
	"source" text NOT NULL,
	"value_enc" text NOT NULL,
	"at" bigint NOT NULL,
	CONSTRAINT "profile_fields_team_id_profile_id_endpoint_id_field_pk" PRIMARY KEY("team_id","profile_id","endpoint_id","field")
);
--> statement-breakpoint
CREATE TABLE "team_branding" (
	"team_id" text PRIMARY KEY NOT NULL,
	"public_id" text NOT NULL,
	"custom_colors" boolean DEFAULT false NOT NULL,
	"public_header" boolean DEFAULT false NOT NULL,
	"accent_color" text DEFAULT '#2563eb' NOT NULL,
	"header_background" text DEFAULT '#171717' NOT NULL,
	"header_text" text DEFAULT '#ffffff' NOT NULL,
	"logo_file" text,
	CONSTRAINT "team_branding_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "team_branding_logo_file_unique" UNIQUE("logo_file")
);
--> statement-breakpoint
CREATE TABLE "team_domains" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"gateway_id" text,
	"hostname" text NOT NULL,
	"cf_hostname_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"ssl_status" text,
	"errors" jsonb,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	"checked_at" bigint,
	CONSTRAINT "team_domains_hostname_unique" UNIQUE("hostname")
);
--> statement-breakpoint
CREATE TABLE "team_invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" text NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"invited_by" text NOT NULL,
	"status" text NOT NULL,
	"created_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"responded_at" bigint
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"team_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"joined_at" bigint NOT NULL,
	"invited_by" text,
	CONSTRAINT "team_members_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"is_personal" boolean DEFAULT false NOT NULL,
	"created_by" text NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_requests" (
	"team_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"request_id" text PRIMARY KEY NOT NULL,
	"endpoint_id" text NOT NULL,
	"gateway_id" text NOT NULL,
	"at" bigint NOT NULL,
	"route" text NOT NULL,
	"status" integer NOT NULL,
	"ms" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"clerk_user_id" text,
	"email" text NOT NULL,
	"first_name" text DEFAULT '' NOT NULL,
	"last_name" text DEFAULT '' NOT NULL,
	"image_url" text,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"last_seen_at" bigint,
	CONSTRAINT "users_clerk_user_id_unique" UNIQUE("clerk_user_id"),
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_states" ADD CONSTRAINT "connection_states_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_states" ADD CONSTRAINT "connection_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connection_tokens" ADD CONSTRAINT "connection_tokens_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_discovery" ADD CONSTRAINT "api_discovery_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_access" ADD CONSTRAINT "gateway_access_gateway_id_gateways_id_fk" FOREIGN KEY ("gateway_id") REFERENCES "public"."gateways"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_access" ADD CONSTRAINT "gateway_access_key_id_gateway_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."gateway_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_endpoints" ADD CONSTRAINT "gateway_endpoints_gateway_id_gateways_id_fk" FOREIGN KEY ("gateway_id") REFERENCES "public"."gateways"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_endpoints" ADD CONSTRAINT "gateway_endpoints_endpoint_id_integrations_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_keys" ADD CONSTRAINT "gateway_keys_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_keys" ADD CONSTRAINT "gateway_keys_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateway_keys" ADD CONSTRAINT "gateway_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateways" ADD CONSTRAINT "gateways_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gateways" ADD CONSTRAINT "gateways_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_hints" ADD CONSTRAINT "identity_hints_endpoint_id_identity_rules_endpoint_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."identity_rules"("endpoint_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_rules" ADD CONSTRAINT "identity_rules_endpoint_id_integrations_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_rules" ADD CONSTRAINT "identity_rules_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_settings" ADD CONSTRAINT "identity_settings_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_states" ADD CONSTRAINT "oauth_states_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_states" ADD CONSTRAINT "oauth_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_tokens" ADD CONSTRAINT "oauth_tokens_integration_id_integrations_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "path_groups" ADD CONSTRAINT "path_groups_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "path_groups" ADD CONSTRAINT "path_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_fields" ADD CONSTRAINT "profile_fields_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_fields" ADD CONSTRAINT "profile_fields_endpoint_id_integrations_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_branding" ADD CONSTRAINT "team_branding_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_domains" ADD CONSTRAINT "team_domains_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_domains" ADD CONSTRAINT "team_domains_gateway_id_gateways_id_fk" FOREIGN KEY ("gateway_id") REFERENCES "public"."gateways"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invitations" ADD CONSTRAINT "team_invitations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_invitations" ADD CONSTRAINT "team_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_requests" ADD CONSTRAINT "user_requests_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_requests" ADD CONSTRAINT "user_requests_endpoint_id_integrations_id_fk" FOREIGN KEY ("endpoint_id") REFERENCES "public"."integrations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_tokens_hash_idx" ON "api_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "api_tokens_user_idx" ON "api_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "audit_events_team_idx" ON "audit_events" USING btree ("team_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_events_integration_idx" ON "audit_events" USING btree ("team_id","integration_id","created_at");--> statement-breakpoint
CREATE INDEX "connection_tokens_expiry_idx" ON "connection_tokens" USING btree ("access_expires_at");--> statement-breakpoint
CREATE INDEX "connections_team_idx" ON "connections" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "gateway_access_reverse" ON "gateway_access" USING btree ("key_id");--> statement-breakpoint
CREATE INDEX "gateway_endpoints_reverse" ON "gateway_endpoints" USING btree ("endpoint_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gateway_keys_hash_idx" ON "gateway_keys" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "gateway_keys_team_idx" ON "gateway_keys" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "gateway_receipts_expiry" ON "gateway_receipts" USING btree ("received");--> statement-breakpoint
CREATE UNIQUE INDEX "gateways_name_idx" ON "gateways" USING btree ("team_id",lower("name"));--> statement-breakpoint
CREATE INDEX "identity_hint_expiry" ON "identity_hints" USING btree ("seen");--> statement-breakpoint
CREATE INDEX "identity_teams" ON "identity_rules" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "integrations_team_idx" ON "integrations" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "integrations_connection_idx" ON "integrations" USING btree ("connection_id");--> statement-breakpoint
CREATE INDEX "integrations_route_lookup" ON "integrations" USING btree ("team_id","route_path") WHERE "integrations"."route_path" is not null;--> statement-breakpoint
CREATE INDEX "oauth_tokens_expiry_idx" ON "oauth_tokens" USING btree ("access_expires_at");--> statement-breakpoint
CREATE INDEX "path_groups_team_idx" ON "path_groups" USING btree ("team_id","created_at");--> statement-breakpoint
CREATE INDEX "profile_expiry" ON "profile_fields" USING btree ("at");--> statement-breakpoint
CREATE INDEX "team_domains_team_idx" ON "team_domains" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_domains_status_idx" ON "team_domains" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "team_invitations_email_idx" ON "team_invitations" USING btree ("email","status");--> statement-breakpoint
CREATE INDEX "team_invitations_team_idx" ON "team_invitations" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_members_user_idx" ON "team_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teams_personal_idx" ON "teams" USING btree ("created_by") WHERE "teams"."is_personal" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "teams_slug_idx" ON "teams" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "profile_activity" ON "user_requests" USING btree ("team_id","profile_id","at");--> statement-breakpoint
CREATE INDEX "activity_expiry" ON "user_requests" USING btree ("at");