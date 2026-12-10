CREATE TABLE `fuelling_ticks` (
	`goal_event_id` text NOT NULL,
	`code` text NOT NULL,
	`date` text NOT NULL,
	CONSTRAINT `fuelling_ticks_pk` PRIMARY KEY(`goal_event_id`, `code`)
);
--> statement-breakpoint
CREATE TABLE `race_answers` (
	`goal_event_id` text NOT NULL,
	`pain_report_id` text NOT NULL,
	`answer` text NOT NULL,
	`restriction` text,
	`date` text NOT NULL,
	CONSTRAINT `race_answers_pk` PRIMARY KEY(`goal_event_id`, `pain_report_id`)
);
--> statement-breakpoint
CREATE TABLE `race_weeks` (
	`goal_event_id` text PRIMARY KEY,
	`date` text NOT NULL,
	`expected_minutes` integer NOT NULL,
	`pacing` text NOT NULL,
	`taper` text NOT NULL,
	`fuelling` text NOT NULL,
	`confirm` text
);
