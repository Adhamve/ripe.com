ALTER TABLE "person" ADD COLUMN "email_status" text DEFAULT 'unchecked' NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "research_status" text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "research_error" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "researched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "fit_reason" text;--> statement-breakpoint
CREATE INDEX "person_ws_email_idx" ON "person" USING btree ("workspace_id","email");