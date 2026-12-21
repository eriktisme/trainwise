ALTER TABLE `confirmed_interruptions` ADD `still_possible` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `interruptions` ADD `still_possible` text DEFAULT '[]' NOT NULL;