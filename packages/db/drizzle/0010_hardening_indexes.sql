CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "users_referred_by_user_id_idx" ON "users" USING btree ("referred_by_user_id");--> statement-breakpoint
CREATE INDEX "users_plan_tier_expires_at_idx" ON "users" USING btree ("plan_tier","plan_expires_at");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_user_action_created_idx" ON "ai_usage_logs" USING btree ("user_id","action_type","created_at" desc);