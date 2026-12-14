-- json keeps each message as it was written; a row kept before keeps the key order jsonb gave it.
ALTER TABLE "coaching"."turns" ALTER COLUMN "messages" SET DATA TYPE json USING "messages"::json;--> statement-breakpoint
ALTER TABLE "coaching"."turns" ALTER COLUMN "messages" SET DEFAULT '[]'::json;
