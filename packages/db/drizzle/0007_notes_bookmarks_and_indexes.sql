CREATE TABLE "chapter_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"chapter_id" uuid NOT NULL,
	"content_md" text DEFAULT '' NOT NULL,
	"is_bookmarked" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chapter_notes" ADD CONSTRAINT "chapter_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_notes" ADD CONSTRAINT "chapter_notes_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chapter_notes" ADD CONSTRAINT "chapter_notes_chapter_id_chapters_id_fk" FOREIGN KEY ("chapter_id") REFERENCES "public"."chapters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "chapter_notes_user_id_chapter_id_uniq" ON "chapter_notes" USING btree ("user_id","chapter_id");--> statement-breakpoint
CREATE INDEX "chapter_notes_user_id_bookmarked_idx" ON "chapter_notes" USING btree ("user_id","is_bookmarked","updated_at" desc);--> statement-breakpoint
CREATE INDEX "chapter_notes_course_id_idx" ON "chapter_notes" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "chapter_progress_chapter_id_idx" ON "chapter_progress" USING btree ("chapter_id");--> statement-breakpoint
CREATE INDEX "enrollments_course_id_status_idx" ON "enrollments" USING btree ("course_id","status");--> statement-breakpoint
CREATE INDEX "orders_course_id_status_idx" ON "orders" USING btree ("course_id","status");--> statement-breakpoint
CREATE INDEX "chapter_discussions_parent_id_idx" ON "chapter_discussions" USING btree ("parent_id");