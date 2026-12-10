ALTER TYPE "public"."notification_status" ADD VALUE IF NOT EXISTS 'LOG_ONLY';--> statement-breakpoint
ALTER TABLE "course_reviews" ADD COLUMN IF NOT EXISTS "report_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "course_reviews" ADD COLUMN IF NOT EXISTS "is_hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "course_reviews" ADD CONSTRAINT "course_reviews_rating_check" CHECK ("course_reviews"."rating" BETWEEN 1 AND 5);
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DROP INDEX IF EXISTS "course_labs_course_id_position_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "course_labs_course_id_position_uniq" ON "course_labs" USING btree ("course_id","position");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_submissions_status_idx" ON "lab_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lab_submissions_lab_id_status_idx" ON "lab_submissions" USING btree ("lab_id","status");--> statement-breakpoint
ALTER TABLE "notification_logs" ADD COLUMN IF NOT EXISTS "idempotency_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "notification_logs_idempotency_key_uniq" ON "notification_logs" USING btree ("idempotency_key");
