CREATE TABLE "mailbox" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"from_name" text NOT NULL,
	"from_email" text NOT NULL,
	"reply_to" text,
	"smtp_host" text NOT NULL,
	"smtp_port" integer NOT NULL,
	"smtp_secure" boolean DEFAULT false NOT NULL,
	"smtp_user" text,
	"smtp_password" text,
	"postal_address" text NOT NULL,
	"daily_limit" integer DEFAULT 30 NOT NULL,
	"timezone" text DEFAULT 'America/Chicago' NOT NULL,
	"send_window" text DEFAULT 'business' NOT NULL,
	"status" text DEFAULT 'untested' NOT NULL,
	"last_error" text,
	"last_tested_at" timestamp with time zone,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outreach" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"campaign_id" text NOT NULL,
	"campaign_lead_id" text NOT NULL,
	"person_id" text NOT NULL,
	"step_id" text NOT NULL,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"draft_id" text,
	"mailbox_id" text,
	"message_id" text,
	"subject" text,
	"to_email" text,
	"note" text,
	"outcome" text,
	"done_by_id" text,
	"due_at" timestamp with time zone NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "unsubscribed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "campaign" ADD COLUMN "mailbox_id" text;--> statement-breakpoint
ALTER TABLE "campaign" ADD COLUMN "launched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "campaign_lead" ADD COLUMN "sequence_status" text DEFAULT 'not_started' NOT NULL;--> statement-breakpoint
ALTER TABLE "campaign_lead" ADD COLUMN "stop_reason" text;--> statement-breakpoint
ALTER TABLE "campaign_lead" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mailbox" ADD CONSTRAINT "mailbox_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailbox" ADD CONSTRAINT "mailbox_created_by_id_user_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_campaign_lead_id_campaign_lead_id_fk" FOREIGN KEY ("campaign_lead_id") REFERENCES "public"."campaign_lead"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_draft_id_message_draft_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."message_draft"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_mailbox_id_mailbox_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailbox"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outreach" ADD CONSTRAINT "outreach_done_by_id_user_id_fk" FOREIGN KEY ("done_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mailbox_ws_idx" ON "mailbox" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outreach_step_unique" ON "outreach" USING btree ("campaign_lead_id","step_id");--> statement-breakpoint
CREATE INDEX "outreach_ws_status_idx" ON "outreach" USING btree ("workspace_id","channel","status");--> statement-breakpoint
CREATE INDEX "outreach_mailbox_sent_idx" ON "outreach" USING btree ("mailbox_id","done_at");