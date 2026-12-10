ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'REFUNDED';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "analytics_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"session_key" text,
	"event_name" text NOT NULL,
	"course_id" uuid,
	"course_slug" text,
	"metadata_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "plan_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referral_code" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referred_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "certificates" ADD COLUMN IF NOT EXISTS "is_public" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "lab_submissions" ADD COLUMN IF NOT EXISTS "is_showcased" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lab_submissions" ADD COLUMN IF NOT EXISTS "report_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lab_submissions" ADD COLUMN IF NOT EXISTS "appeal_reason" text;--> statement-breakpoint
ALTER TABLE "lab_submissions" ADD COLUMN IF NOT EXISTS "appealed_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "analytics_events_name_created_idx" ON "analytics_events" USING btree ("event_name","created_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "analytics_events_course_name_idx" ON "analytics_events" USING btree ("course_id","event_name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_submissions_showcased_status_idx" ON "lab_submissions" USING btree ("is_showcased","status");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "users" ADD CONSTRAINT "users_referral_code_unique" UNIQUE("referral_code");
EXCEPTION WHEN duplicate_object THEN null;
END $$;
