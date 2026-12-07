CREATE SCHEMA "sync";
--> statement-breakpoint
CREATE TABLE "sync"."handled_commands" (
	"athlete_id" uuid NOT NULL,
	"command_id" uuid NOT NULL,
	"name" text NOT NULL,
	"outcome" text,
	"reason" text,
	"message" text,
	"handled_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "handled_commands_athlete_id_command_id_pk" PRIMARY KEY("athlete_id","command_id"),
	CONSTRAINT "handled_commands_answer" CHECK ("sync"."handled_commands"."outcome" is null or "sync"."handled_commands"."outcome" = 'accepted' or ("sync"."handled_commands"."outcome" = 'refused' and "sync"."handled_commands"."reason" is not null and "sync"."handled_commands"."message" is not null))
);
--> statement-breakpoint
ALTER TABLE "sync"."handled_commands" ENABLE ROW LEVEL SECURITY;