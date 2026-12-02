CREATE TABLE "reply" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"mailbox_id" text,
	"person_id" text NOT NULL,
	"campaign_id" text,
	"outreach_id" text,
	"message_id" text NOT NULL,
	"from_email" text NOT NULL,
	"from_name" text,
	"subject" text,
	"text" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"intent" text,
	"intent_reason" text,
	"triage" text DEFAULT 'queued' NOT NULL,
	"draft_reply" text,
	"status" text DEFAULT 'open' NOT NULL,
	"sent_reply" text,
	"sent_at" timestamp with time zone,
	"handled_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_host" text;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_port" integer;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_secure" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_user" text;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_password" text;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_last_uid" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_uid_validity" text;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "imap_error" text;--> statement-breakpoint
ALTER TABLE "mailbox" ADD COLUMN "last_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_mailbox_id_mailbox_id_fk" FOREIGN KEY ("mailbox_id") REFERENCES "public"."mailbox"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_campaign_id_campaign_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaign"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_outreach_id_outreach_id_fk" FOREIGN KEY ("outreach_id") REFERENCES "public"."outreach"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply" ADD CONSTRAINT "reply_handled_by_id_user_id_fk" FOREIGN KEY ("handled_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reply_message_unique" ON "reply" USING btree ("workspace_id","message_id");--> statement-breakpoint
CREATE INDEX "reply_ws_status_idx" ON "reply" USING btree ("workspace_id","status","received_at");