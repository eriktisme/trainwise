CREATE SCHEMA "outbox";
--> statement-breakpoint
CREATE TABLE "outbox"."handled_messages" (
	"message_id" uuid PRIMARY KEY NOT NULL,
	"handled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duplicates" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "outbox"."handled_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "outbox"."messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"athlete_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"relayed_at" timestamp with time zone,
	"dead_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "outbox"."messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "messages_waiting" ON "outbox"."messages" USING btree ("id") WHERE "outbox"."messages"."relayed_at" is null;