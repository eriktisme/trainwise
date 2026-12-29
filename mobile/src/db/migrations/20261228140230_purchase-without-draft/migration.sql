PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_draft_to_accept` (
	`id` integer PRIMARY KEY,
	`draft_id` text,
	`bought_at` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "draft_to_accept_one_row" CHECK("id" = 1)
);
--> statement-breakpoint
INSERT INTO `__new_draft_to_accept`(`id`, `draft_id`) SELECT `id`, `draft_id` FROM `draft_to_accept`;--> statement-breakpoint
DROP TABLE `draft_to_accept`;--> statement-breakpoint
ALTER TABLE `__new_draft_to_accept` RENAME TO `draft_to_accept`;--> statement-breakpoint
PRAGMA foreign_keys=ON;