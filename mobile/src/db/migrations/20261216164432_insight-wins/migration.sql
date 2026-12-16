ALTER TABLE `confirmed_insights` ADD `win` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `confirmed_insights` ADD `notifies` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `insights` ADD `win` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `insights` ADD `notifies` integer DEFAULT true NOT NULL;