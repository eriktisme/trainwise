CREATE TYPE "training"."question_answer" AS ENUM('on-purpose', 'too-tired', 'felt-harder', 'it-hurt');--> statement-breakpoint
CREATE TYPE "training"."question_reason" AS ENUM('cut-short', 'stopped', 'off-target', 'hard-heart-rate');--> statement-breakpoint
CREATE TABLE "training"."activity_questions" (
	"activity_id" uuid,
	"athlete_id" uuid,
	"reasons" "training"."question_reason"[] NOT NULL,
	"expires_on" date NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"answer" "training"."question_answer",
	"pain_id" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "activity_questions_pkey" PRIMARY KEY("athlete_id","activity_id"),
	CONSTRAINT "activity_questions_pain_with_it_hurt" CHECK (("pain_id" is not null) = ("answer" is not distinct from 'it-hurt')),
	CONSTRAINT "activity_questions_answered_with_answer" CHECK (("answered_at" is null) = ("answer" is null))
);
--> statement-breakpoint
ALTER TABLE "training"."activity_questions" ENABLE ROW LEVEL SECURITY;