CREATE TABLE "support"."sendings" (
	"reply_id" uuid PRIMARY KEY,
	"ticket_number" integer NOT NULL,
	"state" text DEFAULT 'sending' NOT NULL,
	"tried_at" timestamp with time zone DEFAULT now() NOT NULL,
	"failure" text,
	"message_id" text,
	"sent_at" timestamp with time zone,
	CONSTRAINT "sendings_state" CHECK ("state" in ('sending', 'sent', 'failed') and ("state" = 'failed') = ("failure" is not null) and ("state" = 'sent') = ("sent_at" is not null)),
	CONSTRAINT "sendings_failure" CHECK ("failure" in ('not set up', 'address refused', 'too many', 'refused'))
);
--> statement-breakpoint
ALTER TABLE "support"."sendings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support"."replies" (
	"id" uuid PRIMARY KEY,
	"ticket_number" integer NOT NULL,
	"answers" uuid NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL,
	"body" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support"."replies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "sendings_ticket" ON "support"."sendings" ("ticket_number");--> statement-breakpoint
CREATE INDEX "replies_ticket" ON "support"."replies" ("ticket_number");--> statement-breakpoint
CREATE INDEX "replies_answers" ON "support"."replies" ("answers");--> statement-breakpoint
ALTER TABLE "support"."sendings" ADD CONSTRAINT "sendings_reply_id_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "support"."replies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support"."sendings" ADD CONSTRAINT "sendings_ticket_number_tickets_number_fkey" FOREIGN KEY ("ticket_number") REFERENCES "support"."tickets"("number") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support"."replies" ADD CONSTRAINT "replies_ticket_number_tickets_number_fkey" FOREIGN KEY ("ticket_number") REFERENCES "support"."tickets"("number") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support"."replies" ADD CONSTRAINT "replies_answers_messages_id_fkey" FOREIGN KEY ("answers") REFERENCES "support"."messages"("id") ON DELETE CASCADE;