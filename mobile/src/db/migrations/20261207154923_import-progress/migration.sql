CREATE TABLE `import_progress` (
	`id` integer PRIMARY KEY,
	`status` text NOT NULL,
	`activities` integer NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	CONSTRAINT "import_progress_one_row" CHECK("id" = 1)
);
