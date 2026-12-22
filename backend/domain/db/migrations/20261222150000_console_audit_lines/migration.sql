CREATE SCHEMA "console";
--> statement-breakpoint
CREATE TABLE "console"."audit_lines" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "console"."audit_lines_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"operator" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"athlete_id" uuid,
	"erased" boolean DEFAULT false NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"ticket_number" integer
);
--> statement-breakpoint
ALTER TABLE "console"."audit_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "audit_lines_athlete" ON "console"."audit_lines" ("athlete_id","id" DESC NULLS LAST);