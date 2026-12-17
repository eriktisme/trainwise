CREATE TABLE `threshold_history` (
	`id` integer PRIMARY KEY,
	`sport` text NOT NULL,
	`measure` text NOT NULL,
	`value` real NOT NULL,
	`set_at` integer NOT NULL
);
