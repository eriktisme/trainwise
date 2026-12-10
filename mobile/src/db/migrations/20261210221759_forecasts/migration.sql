CREATE TABLE `forecasts` (
	`goal_event_id` text PRIMARY KEY,
	`day` text NOT NULL,
	`confidence` text NOT NULL,
	`today` text,
	`on_the_day` text,
	`targets` text NOT NULL,
	`factors` text NOT NULL,
	`gaps` text NOT NULL,
	`improvements` text NOT NULL,
	`history` text NOT NULL
);
