CREATE SCHEMA "support";
--> statement-breakpoint
CREATE TABLE "support"."full_hours" (
	"hour" timestamp with time zone PRIMARY KEY DEFAULT date_trunc('hour', now())
);
--> statement-breakpoint
ALTER TABLE "support"."full_hours" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support"."messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"ticket_number" integer NOT NULL,
	"fingerprint" text NOT NULL UNIQUE,
	"message_id" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"from_address" text,
	"from_name" text NOT NULL,
	"confirmed" boolean NOT NULL,
	"automatic" boolean NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"cut" boolean NOT NULL,
	"attachments" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support"."messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "support"."tickets" (
	"number" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "support"."tickets_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"athlete_id" uuid,
	"sender" text,
	"confirmed" boolean NOT NULL,
	"automatic" boolean NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_mail_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"match_tried_at" timestamp with time zone,
	CONSTRAINT "tickets_state" CHECK ("state" in ('open', 'waiting', 'closed')),
	CONSTRAINT "tickets_closed" CHECK (("state" = 'closed') = ("closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "support"."tickets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "messages_ticket" ON "support"."messages" ("ticket_number","received_at");--> statement-breakpoint
CREATE INDEX "messages_message_id" ON "support"."messages" ("message_id");--> statement-breakpoint
CREATE INDEX "messages_received" ON "support"."messages" ("received_at");--> statement-breakpoint
CREATE INDEX "tickets_state" ON "support"."tickets" ("state","last_mail_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "tickets_athlete" ON "support"."tickets" ("athlete_id");--> statement-breakpoint
CREATE INDEX "tickets_sender" ON "support"."tickets" ("sender");--> statement-breakpoint
ALTER TABLE "support"."messages" ADD CONSTRAINT "messages_ticket_number_tickets_number_fkey" FOREIGN KEY ("ticket_number") REFERENCES "support"."tickets"("number") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "support"."tickets" ADD CONSTRAINT "tickets_athlete_id_athletes_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"."athletes"("id");