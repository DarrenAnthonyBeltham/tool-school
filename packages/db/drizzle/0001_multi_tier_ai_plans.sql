ALTER TYPE "public"."plan_tier" ADD VALUE IF NOT EXISTS 'MAX';--> statement-breakpoint
ALTER TYPE "public"."order_type" ADD VALUE IF NOT EXISTS 'AI_MAX_SUBSCRIPTION';--> statement-breakpoint
ALTER TYPE "public"."ai_action_type" ADD VALUE IF NOT EXISTS 'CHAPTER_SUMMARY';--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."billing_cycle" AS ENUM('MONTHLY', 'ANNUAL');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "plan_billing_cycle" "billing_cycle" DEFAULT 'MONTHLY' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "target_plan_tier" "plan_tier";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "billing_cycle" "billing_cycle";
